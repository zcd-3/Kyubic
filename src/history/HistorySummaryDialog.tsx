import { useEffect, useRef, useState } from "react";
import type { SolveGroup, SolveRecord } from "../types/records";
import {
  formatAccumulatedTime,
  summarizeHistoryGroup,
} from "./historyGroupData";
import type { HistoryMetric } from "./historyAverages";
import { formatHistoryScore, HistoryBestButton } from "./HistoryBestButton";

function formatDateTime(value: string | null): string {
  return value === null
    ? "-"
    : new Date(value).toLocaleString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
}

export function HistorySummaryDialog({
  group,
  records,
  onCancel,
  onExport,
  onImport,
  onJump,
}: {
  group: SolveGroup;
  records: readonly SolveRecord[];
  onCancel(): void;
  onExport(): void;
  onImport(value: unknown): Promise<number | null>;
  onJump(metric: HistoryMetric): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const summary = summarizeHistoryGroup(records);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const importFile = (file: File): void => {
    setBusy(true);
    setMessage(null);
    void file.text()
      .then((text) => {
        try {
          return JSON.parse(text) as unknown;
        } catch {
          throw new Error("记录文件不是有效 JSON");
        }
      })
      .then(onImport)
      .then((count) => {
        if (count !== null) {
          setMessage(`已导入 ${count} 条记录`);
        }
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "无法导入记录");
      })
      .finally(() => setBusy(false));
  };

  return (
    <dialog
      className="history-summary-dialog"
      ref={dialogRef}
      aria-labelledby="history-summary-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel();
        }
      }}
    >
      <form method="dialog">
        <header>
          <div>
            <h2 id="history-summary-title">第 {group} 组数据汇总</h2>
            <p>统计仅包含当前组；导入会覆盖当前组，不影响其他组。</p>
          </div>
          <button
            type="button"
            className="dialog-close"
            aria-label="关闭数据汇总"
            disabled={busy}
            onClick={onCancel}
          >
            ×
          </button>
        </header>

        <dl className="history-summary-grid">
          <div><dt>总次数</dt><dd>{summary.totalSolves}</dd></div>
          <div><dt>完成</dt><dd>{summary.completedSolves}</dd></div>
          <div><dt>DNF</dt><dd>{summary.dnfSolves}</dd></div>
          <div><dt>完成率</dt><dd>{summary.successRatePercent}%</dd></div>
          <div><dt>起始时间</dt><dd>{formatDateTime(summary.oldestRecordAt)}</dd></div>
          <div><dt>结束时间</dt><dd>{formatDateTime(summary.newestRecordAt)}</dd></div>
          <div>
            <dt>观察＋复原总计</dt>
            <dd>{formatAccumulatedTime(summary.totalPracticeTimeMs)}</dd>
          </div>
          <div>
            <dt>估算游玩时长（间隔≤10分钟）</dt>
            <dd>{formatAccumulatedTime(summary.estimatedPlayTimeMs)}</dd>
          </div>
          <div><dt>平均用时</dt><dd>{formatHistoryScore(summary.averageResultTimeMs)}</dd></div>
          <div>
            <dt>最佳单次</dt>
            <dd><HistoryBestButton metric="single" value={summary.bestResultTimeMs} disabled={busy} onJump={onJump} /></dd>
          </div>
          <div><dt>Current Ao5</dt><dd>{formatHistoryScore(summary.currentAo5Ms)}</dd></div>
          <div>
            <dt>Best Ao5</dt>
            <dd><HistoryBestButton metric="ao5" value={summary.bestAo5Ms} disabled={busy} onJump={onJump} /></dd>
          </div>
          <div><dt>Current Ao12</dt><dd>{formatHistoryScore(summary.currentAo12Ms)}</dd></div>
          <div>
            <dt>Best Ao12</dt>
            <dd><HistoryBestButton metric="ao12" value={summary.bestAo12Ms} disabled={busy} onJump={onJump} /></dd>
          </div>
        </dl>

        <p className="history-method-counts">
          CFOP {summary.methodCounts.cfop} · BLD {summary.methodCounts.bld} ·
          Roux {summary.methodCounts.roux}
        </p>
        {message ? <p className="history-transfer-message" role="status">{message}</p> : null}

        <footer>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = "";
              if (file) {
                importFile(file);
              }
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            导入并覆盖
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onExport();
              setMessage(`已导出第 ${group} 组的 ${records.length} 条记录`);
            }}
          >
            导出 JSON
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>关闭</button>
        </footer>
      </form>
    </dialog>
  );
}
