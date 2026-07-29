import type { CubeState } from "../cube/cubeTypes";
import type { TimedMove } from "../types/moves";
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

export function createCfopAnalyzer(): CfopAnalyzer {
  const trackers = {
    white: new CfopProgressTracker(CFOP_FRAMES.white),
    yellow: new CfopProgressTracker(CFOP_FRAMES.yellow),
  };

  function candidates(): CfopCandidateAnalysis[] {
    return Object.values(trackers).map((tracker) => ({
      color: tracker.frame.crossColor,
      frame: tracker.frame,
      milestones: tracker.getMilestones(),
    }));
  }

  return {
    initialize(cubeState) {
      trackers.white.initialize(cubeState);
      trackers.yellow.initialize(cubeState);
    },
    update(cubeState, move) {
      trackers.white.update(cubeState, move);
      trackers.yellow.update(cubeState, move);
    },
    finish() {
      return detectCfopFrame(candidates());
    },
  };
}

