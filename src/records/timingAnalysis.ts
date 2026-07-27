import { TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";
import type { TimedMove } from "../types/moves";
import type { SolvePause } from "../types/records";

export const PAUSE_DETECTION_THRESHOLD_MS = 600;

export interface SolveTimingAnalysis {
  pauses: SolvePause[];
  pauseDurationMs: number;
  pauseThresholdMs: number;
}

export function analyzeSolveTiming(
  moves: TimedMove[],
): SolveTimingAnalysis {
  const pauses: SolvePause[] = [];

  for (let index = 1; index < moves.length; index += 1) {
    const previous = moves[index - 1];
    const current = moves[index];
    const rawGapMs = Math.max(current.tMs - previous.tMs, 0);
    if (rawGapMs < PAUSE_DETECTION_THRESHOLD_MS) {
      continue;
    }

    const startMs = previous.tMs;
    const endMs = Math.max(
      current.tMs - TURN_ANIMATION_DURATION_MS,
      startMs,
    );
    pauses.push({
      afterMoveIndex: previous.index,
      beforeMoveIndex: current.index,
      startMs,
      endMs,
      durationMs: endMs - startMs,
      rawGapMs,
    });
  }

  return {
    pauses,
    pauseDurationMs: pauses.reduce(
      (total, pause) => total + pause.durationMs,
      0,
    ),
    pauseThresholdMs: PAUSE_DETECTION_THRESHOLD_MS,
  };
}
