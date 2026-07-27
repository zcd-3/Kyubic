import type { ReplayMetrics } from "../domain/replayTypes";

export function formatMilliseconds(value: number): string {
  return `${(value / 1000).toFixed(3)} s`;
}

export function formatTps(value: number): string {
  return value.toFixed(2);
}

export function renderMetrics(metrics: ReplayMetrics): HTMLElement {
  const items = [
    ["总时长", formatMilliseconds(metrics.solvingTimeMs)],
    ["总观察", formatMilliseconds(metrics.totalRecognitionTimeMs)],
    ["总执行", formatMilliseconds(metrics.totalExecutionTimeMs)],
    ["TPS", formatTps(metrics.turnsPerSecond)],
    ["观察时间", formatMilliseconds(metrics.inspectionTimeMs)],
  ];
  const container = document.createElement("dl");
  container.className = "metrics";

  for (const [label, value] of items) {
    const card = document.createElement("div");
    card.className = "metric-card";
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    card.append(term, description);
    container.append(card);
  }

  return container;
}
