import type {
  IncomingMessage,
  ServerResponse,
} from "node:http";
import type { Connect, Plugin } from "vite";
import type {
  DeepSeekComparisonInput,
  DeepSeekComparisonResponse,
} from "../src/ai/deepSeekTypes";

export interface DeepSeekProxyConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

interface DeepSeekApiResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
  };
}

const SYSTEM_PROMPT = [
  "你是一名专业的三阶魔方 CFOP 教练。",
  "只能根据给出的序列和步数作评价，不得虚构计时、手法或魔方状态。",
  "玩家序列和推荐序列已经转换到同一个底色视角。",
  "请用简体中文输出三段：结论、关键差异、可执行建议。",
  "同时参考其他底色的最少步数，但不要把换底色当成唯一建议。",
  "总字数不超过 220 字，不使用 Markdown 表格。",
].join("");

const COLOR_LABELS = {
  white: "白底",
  yellow: "黄底",
} as const;

const SLOT_LABELS = {
  "front-left": "前左槽",
  "front-right": "前右槽",
  "back-left": "后左槽",
  "back-right": "后右槽",
} as const;

export function createDeepSeekUserPrompt(
  input: DeepSeekComparisonInput,
): string {
  const otherColors =
    input.otherColorMinimums.length === 0
      ? "无"
      : input.otherColorMinimums
          .map(
            (item) =>
              `${COLOR_LABELS[item.color]}：${item.moveCount} 步，${item.sequence || "空序列"}`,
          )
          .join("\n");
  return [
    `分析类型：${input.kind === "xcross" ? "XCross" : "Cross"}`,
    `玩家底色：${COLOR_LABELS[input.crossColor]}`,
    input.slotId
      ? `XCross 目标槽位：${SLOT_LABELS[input.slotId]}`
      : null,
    `玩家序列（统一坐标）：${input.playerSequence || "空序列"}`,
    `玩家步数：${input.playerMoveCount}`,
    `同底色推荐序列：${input.recommendedSequence || "空序列"}`,
    `同底色推荐步数：${input.recommendedMoveCount}`,
    `其他底色最短解：\n${otherColors}`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
): void {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

async function readJsonBody(
  request: IncomingMessage,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > 32_768) {
      throw new Error("AI 分析数据过大");
    }
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function isComparisonInput(
  value: unknown,
): value is DeepSeekComparisonInput {
  if (!value || typeof value !== "object") {
    return false;
  }
  const input = value as Partial<DeepSeekComparisonInput>;
  return (
    (input.kind === "cross" || input.kind === "xcross") &&
    (input.crossColor === "white" ||
      input.crossColor === "yellow") &&
    typeof input.playerSequence === "string" &&
    input.playerSequence.length <= 2_000 &&
    Number.isInteger(input.playerMoveCount) &&
    typeof input.recommendedSequence === "string" &&
    input.recommendedSequence.length <= 2_000 &&
    Number.isInteger(input.recommendedMoveCount) &&
    Array.isArray(input.otherColorMinimums) &&
    input.otherColorMinimums.length <= 6 &&
    input.otherColorMinimums.every(
      (item) =>
        (item.color === "white" || item.color === "yellow") &&
        Number.isInteger(item.moveCount) &&
        typeof item.sequence === "string" &&
        item.sequence.length <= 2_000,
    )
  );
}

async function handleAnalyze(
  request: IncomingMessage,
  response: ServerResponse,
  config: DeepSeekProxyConfig,
): Promise<void> {
  if (!config.apiKey) {
    sendJson(response, 503, {
      error:
        "DeepSeek API Key 未配置，请在 .env.local 中填写 DEEPSEEK_API_KEY",
    });
    return;
  }
  let input: unknown;
  try {
    input = await readJsonBody(request);
  } catch (error) {
    sendJson(response, 400, {
      error:
        error instanceof Error ? error.message : "无法读取 AI 分析数据",
    });
    return;
  }
  if (!isComparisonInput(input)) {
    sendJson(response, 400, { error: "AI 分析数据格式无效" });
    return;
  }

  try {
    const upstream = await fetch(
      `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: createDeepSeekUserPrompt(input),
            },
          ],
          thinking: { type: "disabled" },
          temperature: 0.2,
          max_tokens: 800,
          stream: false,
        }),
      },
    );
    const payload = (await upstream.json().catch(
      () => ({}),
    )) as DeepSeekApiResponse;
    if (!upstream.ok) {
      sendJson(response, upstream.status, {
        error:
          payload.error?.message ??
          `DeepSeek 请求失败（${upstream.status}）`,
      });
      return;
    }
    const summary = payload.choices?.[0]?.message?.content?.trim();
    if (!summary) {
      sendJson(response, 502, { error: "DeepSeek 没有返回分析文本" });
      return;
    }
    const result: DeepSeekComparisonResponse = {
      summary,
      model: config.model,
    };
    sendJson(response, 200, result);
  } catch (error) {
    sendJson(response, 502, {
      error:
        error instanceof Error
          ? `无法连接 DeepSeek：${error.message}`
          : "无法连接 DeepSeek",
    });
  }
}

function installMiddleware(
  middlewares: Connect.Server,
  config: DeepSeekProxyConfig,
): void {
  middlewares.use(
    "/api/deepseek/analyze",
    (
      request: IncomingMessage,
      response: ServerResponse,
      next: Connect.NextFunction,
    ) => {
      if (request.method !== "POST") {
        if (request.method === "GET") {
          sendJson(response, 405, { error: "仅支持 POST 请求" });
          return;
        }
        next();
        return;
      }
      void handleAnalyze(request, response, config);
    },
  );
}

export function createDeepSeekProxyPlugin(
  config: DeepSeekProxyConfig,
): Plugin {
  return {
    name: "cube-pulse-deepseek-proxy",
    configureServer(server) {
      installMiddleware(server.middlewares, config);
    },
    configurePreviewServer(server) {
      installMiddleware(server.middlewares, config);
    },
  };
}
