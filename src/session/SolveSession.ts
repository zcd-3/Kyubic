import type {
  ScrambleLoadState,
  SolveSession,
} from "../types/session";

export function createInitialSession(
  scrambleLoadState: ScrambleLoadState = "generating",
): SolveSession {
  return {
    status: "ready",
    scrambleSource: "random",
    scrambleLoadState,
    method: "cfop",
    bldFilter: "none",
    bldCodeLengthLimit: 13,
    bld: null,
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

export function canConfigureSession(session: SolveSession): boolean {
  return (
    canReplaceScramble(session) &&
    session.scrambleLoadState !== "generating" &&
    session.scrambleLoadState !== "error"
  );
}

export function canReplaceScramble(session: SolveSession): boolean {
  return (
    session.status === "ready" &&
    session.scrambleIndex === 0 &&
    session.pendingScrambleMove === null &&
    session.deviationMoves.length === 0
  );
}

export function cloneSession(session: SolveSession): SolveSession {
  return {
    ...session,
    bldMnemonicPractice: session.bldMnemonicPractice && structuredClone(session.bldMnemonicPractice),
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
    bld: session.bld
      ? {
          settings: structuredClone(session.bld.settings),
          solveCode: session.bld.solveCode
            ? structuredClone(session.bld.solveCode)
            : null,
          scrambleFilter: session.bld.scrambleFilter,
          trainingCards: structuredClone(session.bld.trainingCards),
          trainingMaterial: session.bld.trainingMaterial
            ? structuredClone(session.bld.trainingMaterial)
            : undefined,
        }
      : null,
  };
}
