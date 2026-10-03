import type {
  SolveGroup,
  SolveRecord,
} from "../types/records";
import type { SessionStatus } from "../types/session";
import { isDnf } from "../records/solveResult";
import { formatTime } from "../replay/replayUtils";
import {
  calculateBestAverage,
  calculateCurrentAverage,
  type BestAverage,
} from "./historyAverages";

function formatBestAverage(average: BestAverage): string {
  if (average === null) {
    return "-";
  }
  return average === "dnf" ? "DNF" : formatTime(average);
}

export function HistorySidebar({
  records,
  status,
  loading,
  busy,
  error,
  onReplay,
  onDelete,
  onClear,
  onSummary,
  group,
  onGroupChange,
  dialogsAvailable = status === "ready",
}: {
  records: SolveRecord[];
  status: SessionStatus;
  loading: boolean;
  busy: boolean;
  error: string | null;
  onReplay(record: SolveRecord): void;
  onDelete(record: SolveRecord): void;
  onClear(): void;
  onSummary(): void;
  group: SolveGroup;
  onGroupChange(group: SolveGroup): void;
  dialogsAvailable?: boolean;
}): React.JSX.Element {
  const replayAvailable =
    status === "ready" || status === "correcting";
  const currentAo5 = calculateCurrentAverage(records, 5);
  const currentAo12 = calculateCurrentAverage(records, 12);
  const bestAo5 = calculateBestAverage(records, 5);
  const bestAo12 = calculateBestAverage(records, 12);

  return (
    <aside className="history-sidebar" aria-label="历史记录">
      <div className="history-header">
        <div className="history-heading">
          <h1>历史记录</h1>
          <span>第 {group} 组 · {records.length} 次</span>
        </div>
        <div className="history-header-actions">
          <label className="history-group-select">
            <span>组别</span>
            <select
              aria-label="历史分组"
              value={group}
              disabled={busy}
              onChange={(event) =>
                onGroupChange(
                  Number(event.currentTarget.value) as SolveGroup,
                )
              }
            >
              {([1, 2, 3, 4, 5] as const).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <button
            className="history-summary-button"
            type="button"
            disabled={loading || busy || !dialogsAvailable}
            onClick={onSummary}
          >
            汇总
          </button>
          <button
            type="button"
            disabled={loading || busy || records.length === 0}
            onClick={onClear}
          >
            清空
          </button>
        </div>
      </div>
      <table className="history-best-table" aria-label="Current Best">
        <thead>
          <tr>
            <th scope="col">指标</th>
            <th scope="col">Current</th>
            <th scope="col">Best</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Ao5</th>
            <td>{formatBestAverage(currentAo5)}</td>
            <td>{formatBestAverage(bestAo5)}</td>
          </tr>
          <tr>
            <th scope="row">Ao12</th>
            <td>{formatBestAverage(currentAo12)}</td>
            <td>{formatBestAverage(bestAo12)}</td>
          </tr>
        </tbody>
      </table>
      <div className="history-table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">复原时间</th>
              <th scope="col">模式</th>
              <th scope="col">
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr key={record.id}>
                <td>
                  {isDnf(record)
                    ? "DNF"
                    : formatTime(
                        record.resultTimeMs ?? record.durationMs,
                      )}
                </td>
                <td>{record.method.toUpperCase()}</td>
                <td>
                  <div className="history-row-actions">
                    <button
                      type="button"
                      disabled={!replayAvailable || busy}
                      onClick={() => onReplay(record)}
                    >
                      回放
                    </button>
                    <button
                      className="is-danger"
                      type="button"
                      disabled={busy}
                      onClick={() => onDelete(record)}
                    >
                      删除
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && records.length === 0 && !error ? (
              <tr>
                <td colSpan={3}>暂无记录</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        {loading ? <p className="history-state">加载中</p> : null}
        {error ? <p className="history-state is-error">{error}</p> : null}
      </div>
    </aside>
  );
}
