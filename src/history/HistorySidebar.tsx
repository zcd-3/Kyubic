import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  SolveGroup,
  SolveRecord,
} from "../types/records";
import type { SessionStatus } from "../types/session";
import {
  calculateHistoryScores,
  historyMetrics,
  type HistoryMetric,
} from "./historyAverages";
import { formatHistoryScore, HistoryBestButton } from "./HistoryBestButton";
import { HistorySummaryDialog } from "./HistorySummaryDialog";

const metricKeys = Object.keys(historyMetrics) as HistoryMetric[];

type SummaryActions = Pick<
  React.ComponentProps<typeof HistorySummaryDialog>,
  "onCancel" | "onExport" | "onImport"
>;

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
  summaryDialog,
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
  summaryDialog?: SummaryActions;
  group: SolveGroup;
  onGroupChange(group: SolveGroup): void;
  dialogsAvailable?: boolean;
}): React.JSX.Element {
  const replayAvailable =
    status === "ready" || status === "correcting";
  const { rows, best } = useMemo(() => calculateHistoryScores(records), [records]);
  const [jump, setJump] = useState<{
    metric: HistoryMetric;
    start: number;
    end: number;
  } | null>(null);
  const targetRef = useRef<HTMLTableCellElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const jumpToBest = (metric: HistoryMetric) => {
    const start = best[metric].index;
    if (start === null) return;
    const { size } = historyMetrics[metric];
    summaryDialog?.onCancel();
    setJump({ metric, start, end: start + size });
  };

  useLayoutEffect(() => {
    setJump(null);
  }, [records]);

  useLayoutEffect(() => {
    const target = targetRef.current;
    const scroller = scrollerRef.current;
    if (!jump || !target || !scroller) return;
    const headerHeight = scroller.querySelector("thead")?.offsetHeight ?? 0;
    const windowHeight = (jump.end - jump.start) * target.offsetHeight;
    const spareHeight = scroller.clientHeight - headerHeight - windowHeight;
    scroller.scrollTop = target.offsetTop - headerHeight - Math.max(0, spareHeight / 2);
    target.focus({ preventScroll: true });
    scroller.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [jump]);

  const sidebar = (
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
          {metricKeys.map((key) => (
            <tr key={key}>
              <th scope="row">{historyMetrics[key].label}</th>
              <td>{formatHistoryScore(rows[0]?.[key].value ?? null)}</td>
              <td>
                <HistoryBestButton
                  metric={key}
                  value={best[key].value}
                  disabled={busy || loading}
                  onJump={jumpToBest}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="history-table-wrap" key={group} ref={scrollerRef}>
        <table className="history-results" aria-label="逐次成绩">
          <thead>
            <tr>
              <th scope="col">#</th>
              {metricKeys.map((key) => (
                <th scope="col" key={key}>{historyMetrics[key].label}</th>
              ))}
              <th scope="col">模式</th>
              <th scope="col">
                <span className="sr-only">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {records.map((record, index) => (
              <tr
                key={record.id}
                className={jump && index >= jump.start && index < jump.end
                  ? "is-in-window" : undefined}
              >
                <th scope="row">{records.length - index}</th>
                {metricKeys.map((key) => {
                  const { value, isRecord } = rows[index][key];
                  const isTarget = jump?.start === index && jump.metric === key;
                  return (
                    <td
                      key={key}
                      ref={isTarget ? targetRef : undefined}
                      tabIndex={isTarget ? -1 : undefined}
                      onBlur={isTarget ? () => setJump(null) : undefined}
                      className={isRecord ? "is-record" : undefined}
                      title={isRecord ? `本组${historyMetrics[key].label}新纪录` : undefined}
                    >
                      {isRecord && <span className="sr-only">新纪录 </span>}
                      {formatHistoryScore(value, true)}
                    </td>
                  );
                })}
                <td className="history-method">{record.method.toUpperCase()}</td>
                <td>
                  <div className="history-row-actions">
                    <button
                      type="button"
                      title="回放"
                      disabled={!replayAvailable || busy}
                      onClick={() => onReplay(record)}
                    >
                      <span className="sr-only">回放</span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 4.5v15l13-7.5z" />
                      </svg>
                    </button>
                    <button
                      className="is-danger"
                      type="button"
                      title="删除"
                      disabled={busy}
                      onClick={() => onDelete(record)}
                    >
                      <span className="sr-only">删除</span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && records.length === 0 && !error ? (
              <tr>
                <td colSpan={6}>暂无记录</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        {loading ? <p className="history-state">加载中</p> : null}
        {error ? <p className="history-state is-error">{error}</p> : null}
      </div>
    </aside>
  );

  return (
    <>
      {sidebar}
      {summaryDialog && (
        <HistorySummaryDialog
          {...summaryDialog}
          group={group}
          records={records}
          onJump={jumpToBest}
        />
      )}
    </>
  );
}
