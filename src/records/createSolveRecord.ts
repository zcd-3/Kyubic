import type { SolveRecord } from "../types/records";
import type { SolveSession } from "../types/session";
import { analyzeSolveTiming } from "./timingAnalysis";

export function createSolveRecord(
  session: SolveSession,
): SolveRecord {
  const durationMs =
    session.solveMoves.at(-1)?.tMs ?? session.durationMs;
  const timing = analyzeSolveTiming(session.solveMoves);

  return {
    id: crypto.randomUUID(),
    method: session.method,
    scramble: session.scramble,
    solutionAlg: session.solveMoves.map((item) => item.move).join(" "),
    inspectionMs: session.inspectionMs,
    durationMs,
    pauseDurationMs: timing.pauseDurationMs,
    pauseThresholdMs: timing.pauseThresholdMs,
    pauses: timing.pauses,
    moves: session.solveMoves.map((move) => ({ ...move })),
    steps: [
      {
        id: "full-solve",
        label: "完整复原",
        startMoveIndex: 0,
        endMoveIndex: Math.max(session.solveMoves.length - 1, 0),
        startMs: 0,
        endMs: durationMs,
      },
    ],
    createdAt: new Date().toISOString(),
  };
}
