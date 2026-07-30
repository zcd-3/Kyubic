import { useEffect, useRef, useState } from "react";
import { CubeSolverClient } from "../analysis/cubeSolverClient";
import type {
  AnalysisCandidate,
  AnalysisKind,
  AnalysisSlotId,
} from "../analysis/analysisTypes";
import { requestDeepSeekComparison } from "../ai/deepSeekClient";
import { isDnf } from "../records/solveResult";
import type {
  AiReplayAnalysis,
  CfopSolveRecord,
  CfopCrossColor,
} from "../types/records";
import {
  createAiComparisonPlan,
  selectAiComparisonKind,
} from "./aiComparison";
import { AnalysisCubeViewer } from "./AnalysisCubeViewer";

const COLOR_LABELS: Record<CfopCrossColor, string> = {
  white: "白底",
  yellow: "黄底",
};

const SLOT_LABELS: Record<AnalysisSlotId, string> = {
  "front-left": "前左",
  "front-right": "前右",
  "back-left": "后左",
  "back-right": "后右",
};

type PanelState =
  | { status: "idle" }
  | { status: "loading"; kind: AnalysisKind }
  | {
      status: "success";
      kind: AnalysisKind;
      candidates: AnalysisCandidate[];
    }
  | { status: "error"; kind: AnalysisKind; message: string };

export function ReplayAnalysisPanel({
  record,
  crossColors,
  aiEnabled,
  onSaveAiAnalysis,
}: {
  record: CfopSolveRecord;
  crossColors: readonly CfopCrossColor[];
  aiEnabled: boolean;
  onSaveAiAnalysis(analysis: AiReplayAnalysis): Promise<void>;
}): React.JSX.Element {
  const clientRef = useRef<CubeSolverClient | null>(null);
  const requestVersionRef = useRef(0);
  const [state, setState] = useState<PanelState>({ status: "idle" });
  const [selectedCandidate, setSelectedCandidate] =
    useState<AnalysisCandidate | null>(null);
  const [playRequestId, setPlayRequestId] = useState(0);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const crossColorKey = crossColors.join(",");

  if (!clientRef.current) {
    clientRef.current = new CubeSolverClient();
  }

  useEffect(() => {
    requestVersionRef.current += 1;
    setState({ status: "idle" });
    setSelectedCandidate(null);
    setPlayRequestId(0);
    setAiBusy(false);
    setAiError(null);
  }, [record.id, crossColorKey]);

  useEffect(
    () => () => {
      clientRef.current?.destroy();
      clientRef.current = null;
    },
    [],
  );

  const runAnalysis = async (
    kind: AnalysisKind,
  ): Promise<AnalysisCandidate[]> => {
    const client = clientRef.current;
    if (!client) {
      throw new Error("最佳解分析器未初始化");
    }
    const version = ++requestVersionRef.current;
    setState({ status: "loading", kind });
    setSelectedCandidate(null);
    setPlayRequestId(0);
    try {
      const candidates = await client.analyze(
        record.scramble,
        kind,
        crossColors,
      );
      if (version !== requestVersionRef.current) {
        throw new Error("最佳解分析请求已被替换");
      }
      if (candidates.length === 0) {
        throw new Error("没有找到有效候选解");
      }
      setState({ status: "success", kind, candidates });
      return candidates;
    } catch (error) {
      if (version === requestVersionRef.current) {
        setState({
          status: "error",
          kind,
          message:
            error instanceof Error
              ? error.message
              : "最佳解分析失败",
        });
      }
      throw error;
    }
  };

  const handleAiAnalysis = async (): Promise<void> => {
    if (isDnf(record) || aiBusy) {
      return;
    }
    const comparisonKind = selectAiComparisonKind(record);
    const hasRequiredAnalysis =
      state.status === "success" &&
      state.kind === comparisonKind;
    setAiBusy(true);
    setAiError(null);
    try {
      const analysisCandidates = hasRequiredAnalysis
        ? state.candidates
        : await runAnalysis(comparisonKind);
      const plan = createAiComparisonPlan(
        record,
        comparisonKind,
        analysisCandidates,
      );
      const result = await requestDeepSeekComparison(plan.input);
      await onSaveAiAnalysis({
        version: 1,
        summary: result.summary,
        generatedAt: new Date().toISOString(),
        provider: "deepseek",
        model: result.model,
        comparisonKind,
        playerCandidate: plan.playerCandidate,
        recommendedCandidate: plan.recommendedCandidate,
      });
    } catch (error) {
      setAiError(
        error instanceof Error ? error.message : "AI 分析失败",
      );
    } finally {
      setAiBusy(false);
    }
  };

  const loading = state.status === "loading";
  const candidates =
    state.status === "success" ? state.candidates : [];
  const dnf = isDnf(record);
  const aiDisabled = dnf || !aiEnabled;
  const aiDisabledTitle = dnf
    ? "DNF 记录不可进行 AI 分析"
    : !aiEnabled
      ? "请先在设置中启用 DeepSeek AI 分析"
      : undefined;

  const playAiCandidate = (candidate: AnalysisCandidate): void => {
    setSelectedCandidate(candidate);
    setPlayRequestId((current) => current + 1);
  };

  return (
    <section className="replay-analysis" aria-label="最佳解分析">
      <div className="analysis-actions">
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            void runAnalysis("cross").catch(() => undefined);
          }}
        >
          {loading && state.kind === "cross"
            ? "Cross 分析中…"
            : "Cross 分析"}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            void runAnalysis("xcross").catch(() => undefined);
          }}
        >
          {loading && state.kind === "xcross"
            ? "XCross 分析中…"
            : "XCross 分析"}
        </button>
      </div>

      <div className="analysis-status" aria-live="polite">
        {state.status === "error" ? state.message : null}
        {state.status === "success"
          ? `找到 ${state.candidates.length} 组候选解`
          : null}
      </div>

      {candidates.length > 0 ? (
        <div className="analysis-candidates">
          {candidates.map((candidate) => (
            <button
              type="button"
              key={candidate.id}
              aria-pressed={selectedCandidate?.id === candidate.id}
              className={
                selectedCandidate?.id === candidate.id ? "is-active" : ""
              }
              onClick={() => {
                setSelectedCandidate(candidate);
                setPlayRequestId((current) => current + 1);
              }}
            >
              {COLOR_LABELS[candidate.crossColor]}
              {candidate.slotId
                ? ` · ${SLOT_LABELS[candidate.slotId]}`
                : ""}
              {` · ${candidate.moveCount} 步`}
            </button>
          ))}
        </div>
      ) : null}

      <AnalysisCubeViewer
        candidate={selectedCandidate}
        playRequestId={playRequestId}
      />

      <div className="ai-output-actions">
        <button
          className="ai-analysis-button"
          type="button"
          disabled={aiDisabled || loading || aiBusy}
          title={aiDisabledTitle}
          onClick={() => {
            void handleAiAnalysis();
          }}
        >
          {aiBusy ? "AI 分析中…" : "AI 分析"}
        </button>
        {record.aiAnalysis?.playerCandidate ? (
          <button
            type="button"
            onClick={() =>
              playAiCandidate(
                record.aiAnalysis!.playerCandidate!,
              )
            }
          >
            播放玩家
            {record.aiAnalysis.comparisonKind === "xcross"
              ? " XCross"
              : " Cross"}
          </button>
        ) : null}
        {record.aiAnalysis?.recommendedCandidate ? (
          <button
            type="button"
            onClick={() =>
              playAiCandidate(
                record.aiAnalysis!.recommendedCandidate!,
              )
            }
          >
            播放推荐
            {record.aiAnalysis.comparisonKind === "xcross"
              ? " XCross"
              : " Cross"}
          </button>
        ) : null}
      </div>

      {aiError ? (
        <div className="ai-analysis-error" role="alert">
          {aiError}
        </div>
      ) : null}

      <textarea
        className="replay-text-output"
        readOnly
        aria-label="AI 复盘总结"
        value={record.aiAnalysis?.summary ?? ""}
        placeholder={
          dnf
            ? "DNF 记录不可进行 AI 分析"
            : !aiEnabled
              ? "请先在设置中启用 DeepSeek AI 分析"
              : "点击 AI 分析后，这里将显示 DeepSeek 的比对结果"
        }
      />
    </section>
  );
}
