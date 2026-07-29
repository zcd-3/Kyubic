import type { SolveSession } from "../types/session";

export function createInitialSession(): SolveSession {
  return {
    status: "ready",
    method: "cfop",
    inputMode: "keyboard",
    bluetoothConnectionState:
      typeof navigator === "undefined" || !("bluetooth" in navigator)
        ? "unsupported"
        : "idle",
    connectedDevice: null,
    inputStreamValid: true,
    inputDiagnostics: [],
    droppedPacketCount: 0,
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
    connectedDevice: session.connectedDevice
      ? { ...session.connectedDevice }
      : null,
    inputDiagnostics: [...session.inputDiagnostics],
  };
}
