import type { CubeastProgress } from "./cubeastTypes";

const API_BASE = "/cubeast-api";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

async function cubeastFetch(
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error("无法连接 Cubeast API，请检查网络或本地代理配置");
  }

  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    throw new Error(`Cubeast API 请求失败：${response.status}`);
  }

  return body;
}

export async function login(
  email: string,
  password: string,
): Promise<string> {
  if (!email.trim()) {
    throw new Error("请先在 src/config.local.ts 中填写 Cubeast 邮箱");
  }

  if (!password) {
    throw new Error("请先在 src/config.local.ts 中填写 Cubeast 密码");
  }

  const raw = await cubeastFetch("/security/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const token = asRecord(raw)?.token;

  if (typeof token !== "string" || token.length === 0) {
    throw new Error("Cubeast 登录响应缺少 token");
  }

  return token;
}

export function getLatestSolveSummary(token: string): Promise<unknown> {
  return cubeastFetch(
    "/solves?per_page=1&sort=date&sort_direction=desc",
    {
      headers: {
        JWT: `Bearer ${token}`,
      },
    },
  );
}

export function getExtendedSolve(
  token: string,
  solveId: string,
): Promise<unknown> {
  return cubeastFetch(
    `/solves/${encodeURIComponent(solveId)}?view=extended`,
    {
      headers: {
        JWT: `Bearer ${token}`,
      },
    },
  );
}

function extractSolveList(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }

  const content = asRecord(value)?.content;
  return Array.isArray(content) ? content : [];
}

export async function getLatestExtendedSolve(
  email: string,
  password: string,
  onProgress: CubeastProgress = () => undefined,
): Promise<unknown> {
  onProgress("正在登录 Cubeast…");
  const token = await login(email, password);

  onProgress("正在获取最新复原…");
  const listRaw = await getLatestSolveSummary(token);
  const solves = extractSolveList(listRaw);

  if (solves.length === 0) {
    throw new Error("Cubeast 没有返回复原记录");
  }

  const first = asRecord(solves[0]);
  const solveId = first?.id;

  if (typeof solveId !== "string" || solveId.length === 0) {
    throw new Error("最新复原记录缺少 id");
  }

  return getExtendedSolve(token, solveId);
}
