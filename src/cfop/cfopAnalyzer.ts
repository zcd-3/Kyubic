import type { CubeState } from "../cube/cubeTypes";
import type { TimedMove } from "../types/moves";
import type { CfopCrossColor } from "../types/records";
import { CFOP_FRAMES } from "./cfopFrame";
import { CfopProgressTracker } from "./cfopProgressTracker";
import { detectCfopFrame } from "./detectCfopFrame";
import type {
  CfopAnalysisResult,
  CfopCandidateAnalysis,
} from "./cfopTypes";

export interface CfopAnalyzer {
  initialize(cubeState: CubeState): void;
  update(cubeState: CubeState, move: TimedMove): void;
  finish(): CfopAnalysisResult;
}

export function createCfopAnalyzer(
  crossColors: readonly CfopCrossColor[] = ["white", "yellow"],
): CfopAnalyzer {
  if (crossColors.length === 0) {
    throw new Error("CFOP 至少需要一种底色");
  }
  const trackers = [...new Set(crossColors)].map(
    (color) => new CfopProgressTracker(CFOP_FRAMES[color]),
  );

  function candidates(): CfopCandidateAnalysis[] {
    return trackers.map((tracker) => ({
      color: tracker.frame.crossColor,
      frame: tracker.frame,
      milestones: tracker.getMilestones(),
    }));
  }

  return {
    initialize(cubeState) {
      trackers.forEach((tracker) => tracker.initialize(cubeState));
    },
    update(cubeState, move) {
      trackers.forEach((tracker) => tracker.update(cubeState, move));
    },
    finish() {
      return detectCfopFrame(candidates());
    },
  };
}
