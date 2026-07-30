import { createCfopSteps } from "../cfop/createCfopSteps";
import type { CfopAnalysisResult } from "../cfop/cfopTypes";
import type {
  CfopCrossColor,
  SolveOutcome,
  SolveRecord,
} from "../types/records";
import type { SolveSession } from "../types/session";
import { analyzeSolveTiming } from "./timingAnalysis";

export function createSolveRecord(
  session: SolveSession,
  analysis: CfopAnalysisResult,
  outcome: SolveOutcome = "completed",
  candidateCrossColors: readonly CfopCrossColor[] = [
    analysis.color,
  ],
): SolveRecord {
  const durationMs =
    outcome === "dnf"
      ? session.durationMs
      : (session.solveMoves.at(-1)?.tMs ?? session.durationMs);
  const timing = analyzeSolveTiming(session.solveMoves);
  const steps = createCfopSteps(
    session.solveMoves,
    analysis.milestones,
    {
      durationMs,
      pauses: timing.pauses,
      outcome,
    },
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
    detectedCfopCrossColor: analysis.color,
    cfopCandidateCrossColors: [...candidateCrossColors],
    cfopFrameId: analysis.frame.id,
    diagnostics: [
      ...analysis.diagnostics,
      ...(outcome === "completed" &&
      analysis.milestones.length < 7
        ? ["cfop-milestones-recovered-at-finish"]
        : []),
      ...session.inputDiagnostics,
    ],
    completedAt: new Date().toISOString(),
  };
}
