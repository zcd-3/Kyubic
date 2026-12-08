import type { CubeColor } from "../bld/bldTypes";
import type { SolveMilestone } from "../types/records";

export const ROUX_STEP_ORDER = ["first-block", "second-block", "cmll", "lse"] as const;
export type RouxStepId = (typeof ROUX_STEP_ORDER)[number];

export const ROUX_STEP_LABELS: Record<RouxStepId, string> = {
  "first-block": "First Block",
  "second-block": "Second Block",
  cmll: "CMLL",
  lse: "LSE",
};

export interface RouxColors {
  bottom: CubeColor;
  firstBlockSide?: CubeColor;
}

export interface RouxAnalysisResult {
  milestones: readonly SolveMilestone<RouxStepId>[];
  colors?: RouxColors;
}
