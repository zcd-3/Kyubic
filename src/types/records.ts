import type { TimedMove } from "./moves";
import type { InputMode } from "./input";
import type {
  AnalysisCandidate,
  AnalysisKind,
} from "../analysis/analysisTypes";
import type {
  BldRecordScrambleFilter,
  BldSettingsV1,
  BldSolveCode,
} from "../bld/bldTypes";
import type {
  BldProgressAnalysisV1,
  BldStepId,
} from "../bld/bldProgressTypes";

export type SolveMethod = "cfop" | "roux" | "bld";
export type SolveGroup = 1 | 2 | 3 | 4 | 5;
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
export type SolveStepId = CfopStepId | BldStepId | "full-solve";
export type SolveStepKind =
  | "cfop"
  | "bld-edge-cycle"
  | "bld-corner-cycle"
  | "bld-parity"
  | "bld-error";

export interface SolveStep {
  id: SolveStepId;
  kind?: SolveStepKind;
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

export interface BldRecordSnapshot {
  version: 2;
  settings: BldSettingsV1;
  solveCode: BldSolveCode;
  scrambleFilter: BldRecordScrambleFilter;
  progress: BldProgressAnalysisV1;
}

export interface SolveRecord {
  id: string;
  group?: SolveGroup;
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
  /** Displayed result. BLD includes inspection; CFOP equals durationMs. */
  resultTimeMs?: number;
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
  detectedCfopCrossColor?: CfopCrossColor;
  cfopCandidateCrossColors?: CfopCrossColor[];
  cfopFrameId?: string;
  bld?: BldRecordSnapshot;
  aiAnalysis?: AiReplayAnalysis;
  diagnostics: string[];
  completedAt: string;
}

export type CfopSolveRecord = SolveRecord & {
  method: "cfop";
  detectedCfopCrossColor: CfopCrossColor;
  cfopFrameId: string;
};

export type BldSolveRecord = SolveRecord & {
  method: "bld";
  bld: BldRecordSnapshot;
};

export function isCfopSolveRecord(
  record: SolveRecord,
): record is CfopSolveRecord {
  return (
    record.method === "cfop" &&
    record.detectedCfopCrossColor !== undefined &&
    record.cfopFrameId !== undefined
  );
}

export function isBldSolveRecord(
  record: SolveRecord,
): record is BldSolveRecord {
  return record.method === "bld" && record.bld?.version === 2;
}
