import type { TimedMove } from "./moves";

export type SolveMethod = "cfop" | "roux" | "bld";

export interface SolveStep {
  id: string;
  label: string;
  startMoveIndex: number;
  endMoveIndex: number;
  startMs: number;
  endMs: number;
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
  scramble: string;
  solutionAlg: string;
  inspectionMs: number;
  durationMs: number;
  pauseDurationMs: number;
  pauseThresholdMs: number;
  pauses: SolvePause[];
  moves: TimedMove[];
  steps: SolveStep[];
  createdAt: string;
}
