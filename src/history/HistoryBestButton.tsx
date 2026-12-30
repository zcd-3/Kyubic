import { formatTime } from "../replay/replayUtils";
import { historyMetrics, type BestAverage, type HistoryMetric } from "./historyAverages";

export function formatHistoryScore(value: BestAverage, compact = false): string {
  if (value === null) return "-";
  if (value === "dnf") return "DNF";
  return formatTime(value, 2, compact ? "clock" : "units");
}

export function HistoryBestButton({
  metric,
  value,
  disabled,
  onJump,
}: {
  metric: HistoryMetric;
  value: BestAverage;
  disabled: boolean;
  onJump(metric: HistoryMetric): void;
}): React.JSX.Element {
  const text = formatHistoryScore(value);
  if (typeof value !== "number") return <>{text}</>;
  const title = `定位到最佳${historyMetrics[metric].label}`;
  return (
    <button
      type="button"
      className="history-best-button"
      title={title}
      aria-label={`${title} ${text}`}
      disabled={disabled}
      onClick={() => onJump(metric)}
    >
      {text}
    </button>
  );
}
