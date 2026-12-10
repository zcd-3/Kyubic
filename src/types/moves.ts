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

export type CubeRotationAxis = "x" | "y" | "z";
export type CubeRotation = `${CubeRotationAxis}${"" | "'" | "2"}`;
export type WideFace = "r" | "l" | "u" | "d" | "f" | "b";
export type WideTurn = `${WideFace}${"" | "'" | "2"}`;

export interface TimedCubeRotation {
  move: CubeRotation;
  tMs: number;
  beforeMoveIndex: number;
  /** This rotation and the layer turn at beforeMoveIndex form one wide turn. */
  wideTurn?: true;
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
