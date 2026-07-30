import type {
  DeepSeekComparisonInput,
  DeepSeekComparisonResponse,
} from "./deepSeekTypes";

interface ErrorResponse {
  error?: string;
}

export async function requestDeepSeekComparison(
  input: DeepSeekComparisonInput,
): Promise<DeepSeekComparisonResponse> {
  const response = await fetch("/api/deepseek/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });
  const payload = (await response.json().catch(() => ({}))) as
    | DeepSeekComparisonResponse
    | ErrorResponse;
  if (!response.ok) {
    throw new Error(
      "error" in payload && payload.error
        ? payload.error
        : `DeepSeek 请求失败（${response.status}）`,
    );
  }
  if (
    !("summary" in payload) ||
    typeof payload.summary !== "string" ||
    !("model" in payload) ||
    typeof payload.model !== "string"
  ) {
    throw new Error("DeepSeek 返回了无效结果");
  }
  return payload;
}
