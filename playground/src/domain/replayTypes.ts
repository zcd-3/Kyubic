export interface TimedMove {
  index: number;
  notation: string;
  timestampMs: number;
}

export interface ReplayStep {
  index: number;
  label: string;
  skipped: boolean;
  hasTurns: boolean;
  startTimeMs: number;
  endTimeMs: number;
  totalTimeMs: number;
  recognitionTimeMs: number;
  executionTimeMs: number;
  turnsPerSecond: number;
  recordedMoves: string;
}

export interface ReplayMetrics {
  solvingTimeMs: number;
  totalRecognitionTimeMs: number;
  totalExecutionTimeMs: number;
  inspectionTimeMs: number;
  turnsPerSecond: number;
}

export interface ReplayData {
  id: string;
  scramble: string;
  moves: TimedMove[];
  moveAlg: string;
  steps: ReplayStep[];
  metrics: ReplayMetrics;
}

export type PlaybackSpeed = 0.25 | 0.5 | 1 | 2 | 4;

export interface ReplaySegment {
  moveIndex: number;
  notation: string;
  realVisualStartMs: number;
  realEndMs: number;
  cubingStartMs: number;
  cubingEndMs: number;
}
