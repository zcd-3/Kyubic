import type { TimedMove } from "./moves";
import type { InputMode } from "./input";

export type SolveMethod = "cfop" | "roux" | "bld";
export type CfopCrossColor = "white" | "yellow";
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
    | "same-move-completion";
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

export interface SolveRecord {
  id: string;
  method: SolveMethod;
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
  cfopFrameId: string;
  diagnostics: string[];
  completedAt: string;
}
