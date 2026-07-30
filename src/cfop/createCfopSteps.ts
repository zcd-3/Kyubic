import type { TimedMove } from "../types/moves";
import type {
  CfopStepId,
  SolveOutcome,
  SolvePause,
  SolveStep,
} from "../types/records";
import { CFOP_STEP_ORDER } from "./cfopProgressTracker";
import type { CfopMilestone } from "./cfopTypes";

export const CFOP_STEP_LABELS: Record<CfopStepId, string> = {
  cross: "Cross",
  "f2l-1": "F2L 1",
  "f2l-2": "F2L 2",
  "f2l-3": "F2L 3",
  "f2l-4": "F2L 4",
  oll: "OLL",
  pll: "PLL",
};

export interface CfopStepTimingInput {
  durationMs: number;
  pauses: readonly SolvePause[];
  outcome?: SolveOutcome;
}

export function createCfopSteps(
  moves: readonly TimedMove[],
  milestones: readonly CfopMilestone[],
  timing: CfopStepTimingInput,
): SolveStep[] {
  const byId = new Map(milestones.map((item) => [item.stepId, item]));
  const outcome = timing.outcome ?? "completed";
  let previousEndMs = 0;
  let previousMilestone: CfopMilestone | null = null;
  let lastOwnedMoveIndex = -1;
  let dnfIncompleteAssigned = false;

  const steps = CFOP_STEP_ORDER.map((stepId) => {
    const milestone = byId.get(stepId);
    if (!milestone) {
      const completedFallback = outcome === "completed";
      const incomplete = !completedFallback && !dnfIncompleteAssigned;
      const ownsRemainingMoves =
        (completedFallback && !dnfIncompleteAssigned) || incomplete;
      const startMoveIndex = lastOwnedMoveIndex + 1;
      const endMoveIndex = ownsRemainingMoves
        ? moves.length - 1
        : lastOwnedMoveIndex;
      const step: SolveStep = {
        id: stepId,
        label: CFOP_STEP_LABELS[stepId],
        startMoveIndex,
        endMoveIndex,
        startMs: ownsRemainingMoves ? previousEndMs : timing.durationMs,
        endMs: timing.durationMs,
        durationMs: ownsRemainingMoves
          ? Math.max(timing.durationMs - previousEndMs, 0)
          : 0,
        inspectMs: 0,
        executeMs: ownsRemainingMoves
          ? Math.max(timing.durationMs - previousEndMs, 0)
          : 0,
        moveCount: ownsRemainingMoves
          ? Math.max(endMoveIndex - startMoveIndex + 1, 0)
          : 0,
        skipped: !ownsRemainingMoves,
        skippedReason: ownsRemainingMoves
          ? undefined
          : completedFallback
            ? "same-move-completion"
            : "dnf-not-reached",
        completion: completedFallback
          ? "completed"
          : incomplete
            ? "incomplete"
            : "not-reached",
      };
      if (ownsRemainingMoves) {
        dnfIncompleteAssigned = true;
        lastOwnedMoveIndex = endMoveIndex;
        previousEndMs = timing.durationMs;
      }
      return step;
    }
    const initialSkip =
      milestone.completionSource === "initial-state";
    const sameMoveSkip =
      !initialSkip &&
      previousMilestone !== null &&
      milestone.completedAtMoveIndex ===
        previousMilestone.completedAtMoveIndex;
    const skipped = initialSkip || sameMoveSkip;
    const endMs =
      stepId === "pll"
        ? timing.durationMs
        : milestone.completedAtMs;
    const startMs = skipped ? endMs : previousEndMs;
    const startMoveIndex = lastOwnedMoveIndex + 1;
    const endMoveIndex = skipped
      ? lastOwnedMoveIndex
      : milestone.completedAtMoveIndex;
    const moveCount = skipped
      ? 0
      : Math.max(endMoveIndex - startMoveIndex + 1, 0);

    const step: SolveStep = {
      id: stepId,
      label: CFOP_STEP_LABELS[stepId],
      startMoveIndex,
      endMoveIndex,
      startMs,
      endMs,
      durationMs: skipped ? 0 : Math.max(endMs - startMs, 0),
      inspectMs: 0,
      executeMs: skipped ? 0 : Math.max(endMs - startMs, 0),
      moveCount,
      skipped,
      skippedReason: initialSkip
        ? "initial-state-complete"
        : sameMoveSkip
          ? "same-move-completion"
          : undefined,
      completion: "completed",
      slotId: milestone.newSlotId,
    };

    if (!skipped) {
      lastOwnedMoveIndex = endMoveIndex;
      previousEndMs = endMs;
    }
    previousMilestone = milestone;
    return step;
  });

  for (const pause of timing.pauses) {
    const owner = steps.find(
      (step) =>
        !step.skipped &&
        pause.beforeMoveIndex >= step.startMoveIndex &&
        pause.beforeMoveIndex <= step.endMoveIndex,
    );
    if (!owner) {
      continue;
    }
    owner.inspectMs += pause.durationMs;
    owner.executeMs = Math.max(
      owner.executeMs - pause.durationMs,
      0,
    );
  }

  // Preserve full move coverage even if the final state emitted several
  // simultaneous milestones.
  const lastActive = [...steps].reverse().find((step) => !step.skipped);
  if (
    lastActive &&
    moves.length > 0 &&
    lastActive.endMoveIndex < moves.length - 1
  ) {
    lastActive.endMoveIndex = moves.length - 1;
    lastActive.moveCount =
      lastActive.endMoveIndex - lastActive.startMoveIndex + 1;
  }

  return steps;
}
