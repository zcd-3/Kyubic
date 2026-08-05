import type { BldSolveRecord } from "../types/records";

export interface BldReplayAiPlaceholderProps {
  record: BldSolveRecord;
  onAnalyze?: (record: BldSolveRecord) => Promise<string>;
}
export function BldReplayAiPlaceholder({
  record: _record,
  onAnalyze,
}: BldReplayAiPlaceholderProps): React.JSX.Element {
  const available = onAnalyze !== undefined;
  return (
    <section className="replay-analysis bld-ai-placeholder" aria-label="BLD AI 分析">
      <div className="analysis-actions">
        <button
          type="button"
          disabled={!available}
          title={available ? undefined : "BLD AI 分析功能暂未开放"}
        >
          AI 分析（暂未开放）
        </button>
      </div>
      <textarea
        className="replay-text-output"
        readOnly
        aria-label="BLD AI 复盘总结"
        value=""
        placeholder="BLD AI 分析功能暂未开放"
      />
    </section>
  );
}
