import type { TimedMove } from "./moves";
import type { SolveMethod } from "./records";
import type {
  PendingScrambleMove,
  ScrambleToken,
} from "./scramble";

export type SessionStatus =
  | "ready"
  | "scrambling"
  | "correcting"
  | "countdown"
  | "inspection"
  | "solving"
  | "finished";

export interface SolveSession {
  status: SessionStatus;
  method: SolveMethod;
  scramble: string;
  scrambleTokens: ScrambleToken[];
  scrambleIndex: number;
  pendingScrambleMove: PendingScrambleMove | null;
  deviationMoves: string[];
  correctionMoves: string[];
  inspectionStartedAt: number | null;
  solveStartedAt: number | null;
  inspectionMs: number;
  durationMs: number;
  solveMoves: TimedMove[];
  errorMessage: string | null;
  countdownValue: number | null;
}
