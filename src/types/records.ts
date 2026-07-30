import type { TimedMove } from "./moves";
import type { InputMode } from "./input";
import type {
  AnalysisCandidate,
  AnalysisKind,
} from "../analysis/analysisTypes";

export type SolveMethod = "cfop" | "roux" | "bld";
export type CfopCrossColor = "white" | "yellow";
export type SolveOutcome = "completed" | "dnf";
export type SolveStepCompletion =
  | "completed"
  | "incomplete"
  | "not-reached";
export type CfopStepId =
  | "cross"
  | "f2l-1"
  | "f2l-2"
  | "f2l-3"
  | "f2l-4"
  | "oll"
  | "pll";

export interface SolveStep {
  id: CfopStepId | "full-solve";
  label: string;
  startMoveIndex: number;
  endMoveIndex: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  inspectMs: number;
  executeMs: number;
  moveCount: number;
  skipped: boolean;
  skippedReason?:
    | "initial-state-complete"
    | "same-move-completion"
    | "dnf-not-reached";
  completion?: SolveStepCompletion;
  slotId?: string;
}

export interface SolvePause {
  afterMoveIndex: number;
  beforeMoveIndex: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  rawGapMs: number;
}

export interface AiReplayAnalysis {
  version: 1;
  summary: string;
  generatedAt: string;
  provider?: "deepseek";
  model?: string;
  comparisonKind?: AnalysisKind;
  playerCandidate?: AnalysisCandidate;
  recommendedCandidate?: AnalysisCandidate;
}

export interface SolveRecord {
  id: string;
  method: SolveMethod;
  outcome?: SolveOutcome;
  analysisVersion: 2;
  input: {
    mode: InputMode;
    source: "keyboard" | "bluetooth";
    deviceModel?: "Moyu WeiLong V10 AI";
    protocol?: "moyu-ai-v10";
    timingSource: "host" | "device-clock-fitted";
    droppedPacketCount: number;
  };
  scramble: string;
  solutionAlg: string;
  /** Time from completing the scramble to the first solving turn. */
  inspectionMs: number;
  durationMs: number;
  pauseDurationMs: number;
  pauseThresholdMs: number;
  /** In-solve recognition/pause time only; excludes inspectionMs. */
  totalInspectMs: number;
  totalExecuteMs: number;
  /** Sum of stage inspect and execute time; equals durationMs. */
  totalSessionMs: number;
  timingEstimateVersion: 1;
  pauses: SolvePause[];
  moves: TimedMove[];
  steps: SolveStep[];
  detectedCfopCrossColor: CfopCrossColor;
  cfopCandidateCrossColors?: CfopCrossColor[];
  cfopFrameId: string;
  aiAnalysis?: AiReplayAnalysis;
  diagnostics: string[];
  completedAt: string;
}
