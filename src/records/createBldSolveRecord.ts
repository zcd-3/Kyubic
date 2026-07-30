import type { SolveOutcome, SolveRecord, SolveStep } from "../types/records";
import type { SolveSession } from "../types/session";
import { analyzeSolveTiming } from "./timingAnalysis";

export function createBldSolveRecord(
  session: SolveSession,
  outcome: SolveOutcome = "completed",
): SolveRecord {
  if (!session.bld?.solveCode) {
    throw new Error("盲拧记录缺少 solving code");
  }
  const durationMs =
    outcome === "dnf"
      ? session.durationMs
      : (session.solveMoves.at(-1)?.tMs ?? session.durationMs);
  const timing = analyzeSolveTiming(session.solveMoves);
  const step: SolveStep = {
    id: "all",
    label: "All",
    startMoveIndex: 0,
    endMoveIndex: Math.max(0, session.solveMoves.length - 1),
    startMs: 0,
    endMs: durationMs,
    durationMs,
    inspectMs: timing.pauseDurationMs,
    executeMs: Math.max(0, durationMs - timing.pauseDurationMs),
    moveCount: session.solveMoves.length,
    skipped: false,
    completion: outcome === "completed" ? "completed" : "incomplete",
  };
  return {
    id: crypto.randomUUID(),
    method: "bld",
    outcome,
    analysisVersion: 2,
    input: {
      mode: session.inputMode,
      source:
        session.inputMode === "bluetooth" ? "bluetooth" : "keyboard",
      deviceModel:
        session.connectedDevice?.protocol === "moyu-ai-v10"
          ? "Moyu WeiLong V10 AI"
          : undefined,
      protocol: session.connectedDevice?.protocol,
      timingSource: session.solveMoves.some(
        (move) => move.sourceTimestampMs !== undefined,
      )
        ? "device-clock-fitted"
        : "host",
      droppedPacketCount: session.droppedPacketCount,
    },
    scramble: session.scramble,
    solutionAlg: session.solveMoves.map((item) => item.move).join(" "),
    inspectionMs: session.inspectionMs,
    resultTimeMs: session.inspectionMs + durationMs,
    durationMs,
    pauseDurationMs: timing.pauseDurationMs,
    pauseThresholdMs: timing.pauseThresholdMs,
    totalInspectMs: timing.pauseDurationMs,
    totalExecuteMs: Math.max(0, durationMs - timing.pauseDurationMs),
    totalSessionMs: durationMs,
    timingEstimateVersion: 1,
    pauses: timing.pauses,
    moves: session.solveMoves.map((move) => ({ ...move })),
    steps: [step],
    bld: {
      version: 1,
      settings: structuredClone(session.bld.settings),
      solveCode: structuredClone(session.bld.solveCode),
      scrambleFilter: session.bld.scrambleFilter,
    },
    diagnostics: [...session.inputDiagnostics],
    completedAt: new Date().toISOString(),
  };
}
