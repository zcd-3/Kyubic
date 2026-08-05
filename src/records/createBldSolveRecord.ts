import type { BldProgressAnalysisResult } from "../bld/bldProgressTypes";
import type {
  SolveOutcome,
  SolvePause,
  SolveRecord,
  SolveStep,
} from "../types/records";
import type { SolveSession } from "../types/session";
import { analyzeSolveTiming } from "./timingAnalysis";

export function createBldSolveRecord(
  session: SolveSession,
  analysis: BldProgressAnalysisResult,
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
  const steps = createBldSteps(
    analysis,
    timing.pauses,
  );
  const totalInspectMs = steps.reduce(
    (total, step) => total + step.inspectMs,
    0,
  );
  const totalExecuteMs = steps.reduce(
    (total, step) => total + step.executeMs,
    0,
  );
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
    totalInspectMs,
    totalExecuteMs,
    totalSessionMs: durationMs,
    timingEstimateVersion: 1,
    pauses: timing.pauses,
    moves: session.solveMoves.map((move) => ({ ...move })),
    steps,
    bld: {
      version: 2,
      settings: structuredClone(session.bld.settings),
      solveCode: structuredClone(session.bld.solveCode),
      scrambleFilter: session.bld.scrambleFilter,
      progress: structuredClone(analysis.progress),
    },
    diagnostics: [
      ...session.inputDiagnostics,
      ...analysis.diagnostics,
    ],
    completedAt: new Date().toISOString(),
  };
}

function createBldSteps(
  analysis: BldProgressAnalysisResult,
  pauses: readonly SolvePause[],
): SolveStep[] {
  const steps = analysis.detectedSteps.map<SolveStep>((detected) => {
    const durationMs = Math.max(detected.endMs - detected.startMs, 0);
    return {
      id: detected.id,
      kind: detected.kind,
      label: detected.label,
      startMoveIndex: detected.startMoveIndex,
      endMoveIndex: detected.endMoveIndex,
      startMs: detected.startMs,
      endMs: detected.endMs,
      durationMs,
      inspectMs: 0,
      executeMs: durationMs,
      moveCount: Math.max(
        detected.endMoveIndex - detected.startMoveIndex + 1,
        0,
      ),
      skipped: false,
      completion:
        detected.kind === "bld-error" ? "incomplete" : "completed",
    };
  });

  for (const pause of pauses) {
    const owner = findPauseOwner(steps, pause);
    if (!owner) {
      continue;
    }
    owner.inspectMs += pause.durationMs;
    owner.executeMs = Math.max(
      owner.durationMs - owner.inspectMs,
      0,
    );
  }
  return steps;
}

function findPauseOwner(
  steps: readonly SolveStep[],
  pause: SolvePause,
): SolveStep | undefined {
  return steps.find(
    (step) =>
      pause.beforeMoveIndex >= step.startMoveIndex &&
      pause.beforeMoveIndex <= step.endMoveIndex,
  );
}
