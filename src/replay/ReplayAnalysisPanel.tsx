import { useEffect, useRef, useState } from "react";
import { CubeSolverClient } from "../analysis/cubeSolverClient";
import type {
  AnalysisCandidate,
  AnalysisKind,
  AnalysisSlotId,
} from "../analysis/analysisTypes";
import type {
  CfopCrossColor,
  CfopSolveRecord,
} from "../types/records";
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
}: {
  record: CfopSolveRecord;
  crossColors: readonly CfopCrossColor[];
}): React.JSX.Element {
  const clientRef = useRef<CubeSolverClient | null>(null);
  const requestVersionRef = useRef(0);
  const [state, setState] = useState<PanelState>({ status: "idle" });
  const [selectedCandidate, setSelectedCandidate] =
    useState<AnalysisCandidate | null>(null);
  const [playRequestId, setPlayRequestId] = useState(0);
  const crossColorKey = crossColors.join(",");

  if (!clientRef.current) {
    clientRef.current = new CubeSolverClient();
  }

  useEffect(() => {
    requestVersionRef.current += 1;
    setState({ status: "idle" });
    setSelectedCandidate(null);
    setPlayRequestId(0);
  }, [record.id, crossColorKey]);

  useEffect(
    () => () => {
      clientRef.current?.destroy();
      clientRef.current = null;
    },
    [],
  );

  const runAnalysis = async (kind: AnalysisKind): Promise<void> => {
    const client = clientRef.current;
    if (!client) {
      return;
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
        return;
      }
      if (candidates.length === 0) {
        throw new Error("没有找到有效候选解");
      }
      setState({ status: "success", kind, candidates });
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
    }
  };

  const loading = state.status === "loading";
  const candidates =
    state.status === "success" ? state.candidates : [];

  return (
    <section className="replay-analysis" aria-label="最佳解分析">
      <div className="analysis-actions">
        <button
          type="button"
          disabled={loading}
          onClick={() => void runAnalysis("cross")}
        >
          {loading && state.kind === "cross"
            ? "Cross 分析中…"
            : "Cross 分析"}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runAnalysis("xcross")}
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
    </section>
  );
}
