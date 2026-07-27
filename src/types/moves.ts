export type Face = "U" | "D" | "L" | "R" | "F" | "B";

export interface NormalizedMove {
  family: Face;
  amount: -1 | 1 | 2;
  notation: string;
}

export interface TimedMove {
  index: number;
  move: string;
  tMs: number;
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
  source: MoveInputSource;
  sourceTimestampMs?: number;
  sequence?: number;
}
