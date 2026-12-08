import type { TimedMove } from "../types/moves";
import type { CfopStepId, SolveStep } from "../types/records";
import {
  createMilestoneSteps,
  type SolveStepTimingInput,
} from "../records/createMilestoneSteps";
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

export type CfopStepTimingInput = SolveStepTimingInput;

export function createCfopSteps(
  moves: readonly TimedMove[],
  milestones: readonly CfopMilestone[],
  timing: CfopStepTimingInput,
): SolveStep[] {
  return createMilestoneSteps(
    moves,
    milestones,
    timing,
    CFOP_STEP_ORDER,
    CFOP_STEP_LABELS,
  );
}
