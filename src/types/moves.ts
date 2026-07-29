export type Face =
  | "U"
  | "D"
  | "L"
  | "R"
  | "F"
  | "B"
  | "M"
  | "S"
  | "E";

export interface NormalizedMove {
  family: Face;
  amount: -1 | 1 | 2;
  notation: string;
}

export interface TimedMove {
  index: number;
  move: string;
  tMs: number;
  hostReceivedAtMs?: number;
  source?: MoveInputSource;
  sourceTimestampMs?: number;
  sequence?: number;
}

export type MoveInputSource =
  | "keyboard"
  | "debug-button"
  | "bluetooth"
  | "bluetooth-simulator";

export interface MoveInputEvent {
  move: string;
  receivedAt: number;
  effectiveAt?: number;
  source: MoveInputSource;
  sourceTimestampMs?: number;
  sequence?: number;
}
