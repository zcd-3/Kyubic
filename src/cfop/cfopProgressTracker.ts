import type { CubeState } from "../cube/cubeTypes";
import type { TimedMove } from "../types/moves";
import type { CfopStepId } from "../types/records";
import { inspectCfopState } from "./cfopStateInspector";
import type {
  CfopFrame,
  CfopMilestone,
  CfopStateSnapshot,
  F2LSlotId,
} from "./cfopTypes";

export const CFOP_STEP_ORDER: readonly CfopStepId[] = [
  "cross",
  "f2l-1",
  "f2l-2",
  "f2l-3",
  "f2l-4",
  "oll",
  "pll",
];

function stepComplete(
  stepId: CfopStepId,
  snapshot: CfopStateSnapshot,
): boolean {
  switch (stepId) {
    case "cross":
      return snapshot.crossComplete;
    case "f2l-1":
      return snapshot.solvedF2LSlots.length >= 1;
    case "f2l-2":
      return snapshot.solvedF2LSlots.length >= 2;
    case "f2l-3":
      return snapshot.solvedF2LSlots.length >= 3;
    case "f2l-4":
      return snapshot.solvedF2LSlots.length >= 4;
    case "oll":
      return snapshot.ollComplete;
    case "pll":
      return snapshot.solved;
  }
}

export class CfopProgressTracker {
  private readonly milestones: CfopMilestone[] = [];
  private previousSlots = new Set<F2LSlotId>();

  constructor(readonly frame: CfopFrame) {}

  initialize(cubeState: CubeState): readonly CfopMilestone[] {
    this.milestones.length = 0;
    this.previousSlots.clear();
    return this.capture(cubeState, -1, 0, "initial-state");
  }

  update(
    cubeState: CubeState,
    move: TimedMove,
  ): readonly CfopMilestone[] {
    return this.capture(cubeState, move.index, move.tMs, "move");
  }

  getMilestones(): readonly CfopMilestone[] {
    return this.milestones;
  }

  private capture(
    cubeState: CubeState,
    moveIndex: number,
    tMs: number,
    source: CfopMilestone["completionSource"],
  ): readonly CfopMilestone[] {
    const snapshot = inspectCfopState(cubeState, this.frame);
    const currentSlots = new Set(snapshot.solvedF2LSlots);
    const newSlots = snapshot.solvedF2LSlots.filter(
      (slotId) => !this.previousSlots.has(slotId),
    );
    const added: CfopMilestone[] = [];

    while (this.milestones.length < CFOP_STEP_ORDER.length) {
      const stepId = CFOP_STEP_ORDER[this.milestones.length];
      if (!stepComplete(stepId, snapshot)) {
        break;
      }
      const f2lIndex = stepId.startsWith("f2l-")
        ? Number(stepId.at(-1)) - 1
        : -1;
      const milestone: CfopMilestone = {
        stepId,
        completedAtMoveIndex: moveIndex,
        completedAtMs: tMs,
        solvedSlotIds: [...snapshot.solvedF2LSlots],
        completionSource: source,
        newSlotId:
          f2lIndex >= 0
            ? newSlots[f2lIndex] ??
              snapshot.solvedF2LSlots[f2lIndex]
            : undefined,
      };
      this.milestones.push(milestone);
      added.push(milestone);
    }

    this.previousSlots = currentSlots;
    return added;
  }
}

