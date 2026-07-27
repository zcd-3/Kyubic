import type { SolveSession } from "../types/session";

export function createInitialSession(): SolveSession {
  return {
    status: "ready",
    method: "cfop",
    scramble: "",
    scrambleTokens: [],
    scrambleIndex: 0,
    pendingScrambleMove: null,
    deviationMoves: [],
    correctionMoves: [],
    inspectionStartedAt: null,
    solveStartedAt: null,
    inspectionMs: 0,
    durationMs: 0,
    solveMoves: [],
    errorMessage: null,
    countdownValue: null,
  };
}

export function cloneSession(session: SolveSession): SolveSession {
  return {
    ...session,
    scrambleTokens: session.scrambleTokens.map((token) => ({ ...token })),
    pendingScrambleMove: session.pendingScrambleMove
      ? {
          ...session.pendingScrambleMove,
          receivedMoves: [...session.pendingScrambleMove.receivedMoves],
        }
      : null,
    deviationMoves: [...session.deviationMoves],
    correctionMoves: [...session.correctionMoves],
    solveMoves: session.solveMoves.map((move) => ({ ...move })),
  };
}
