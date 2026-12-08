import { createCfopSteps } from "../cfop/createCfopSteps";
import type { CfopAnalysisResult } from "../cfop/cfopTypes";
import {
  ROUX_STEP_LABELS,
  ROUX_STEP_ORDER,
  type RouxAnalysisResult,
} from "../roux/rouxTypes";
import type {
  CfopCrossColor,
  SolveOutcome,
  SolveRecord,
  SolveStep,
} from "../types/records";
import type { SolveSession } from "../types/session";
import {
  createMilestoneSteps,
  type SolveStepTimingInput,
} from "./createMilestoneSteps";
import { analyzeSolveTiming } from "./timingAnalysis";

export function createSolveRecord(
  session: SolveSession,
  analysis: CfopAnalysisResult,
  outcome: SolveOutcome = "completed",
  candidateCrossColors: readonly CfopCrossColor[] = [
    analysis.color,
  ],
): SolveRecord {
  const record = createTimedSolveRecord(session, outcome, (timing) =>
    createCfopSteps(session.solveMoves, analysis.milestones, timing),
  );
  return {
    ...record,
    detectedCfopCrossColor: analysis.color,
    cfopCandidateCrossColors: [...candidateCrossColors],
    cfopFrameId: analysis.frame.id,
    diagnostics: [
      ...analysis.diagnostics,
      ...(outcome === "completed" && analysis.milestones.length < 7
        ? ["cfop-milestones-recovered-at-finish"]
        : []),
      ...record.diagnostics,
    ],
  };
}

export function createRouxSolveRecord(
  session: SolveSession,
  analysis: RouxAnalysisResult,
  outcome: SolveOutcome,
): SolveRecord {
  const record = createTimedSolveRecord(session, outcome, (timing) =>
    createMilestoneSteps(
      session.solveMoves,
      analysis.milestones,
      timing,
      ROUX_STEP_ORDER,
      ROUX_STEP_LABELS,
    ),
  );
  if (analysis.colors) {
    record.rouxColors = analysis.colors;
  }
  return record;
}

function createTimedSolveRecord(
  session: SolveSession,
  outcome: SolveOutcome,
  createSteps: (timing: SolveStepTimingInput) => SolveStep[],
): SolveRecord {
  const durationMs =
    outcome === "dnf"
      ? session.durationMs
      : (session.solveMoves.at(-1)?.tMs ?? session.durationMs);
  const timing = analyzeSolveTiming(session.solveMoves);
  const steps = createSteps({ durationMs, pauses: timing.pauses, outcome });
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
    method: session.method,
    outcome,
    analysisVersion: 2,
    input: {
      mode: session.inputMode,
      source:
        session.inputMode === "bluetooth"
          ? "bluetooth"
          : "keyboard",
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
    resultTimeMs: durationMs,
    durationMs,
    pauseDurationMs: timing.pauseDurationMs,
    pauseThresholdMs: timing.pauseThresholdMs,
    totalInspectMs,
    totalExecuteMs,
    totalSessionMs: totalInspectMs + totalExecuteMs,
    timingEstimateVersion: 1,
    pauses: timing.pauses,
    moves: session.solveMoves.map((move) => ({ ...move })),
    steps,
    diagnostics: [...session.inputDiagnostics],
    completedAt: new Date().toISOString(),
  };
}
