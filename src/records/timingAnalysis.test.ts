import { describe, expect, it } from "vitest";
import type { TimedMove } from "../types/moves";
import {
  analyzeSolveTiming,
  PAUSE_DETECTION_THRESHOLD_MS,
} from "./timingAnalysis";

describe("analyzeSolveTiming", () => {
  it("keeps raw move intervals and derives long idle gaps", () => {
    const moves: TimedMove[] = [
      { index: 0, move: "R", tMs: 0 },
      { index: 1, move: "U", tMs: 240 },
      { index: 2, move: "F'", tMs: 1240 },
    ];
    const analysis = analyzeSolveTiming(moves);

    expect(analysis.pauseThresholdMs).toBe(
      PAUSE_DETECTION_THRESHOLD_MS,
    );
    expect(analysis.pauses).toEqual([
      {
        afterMoveIndex: 1,
        beforeMoveIndex: 2,
        startMs: 240,
        endMs: 1060,
        durationMs: 820,
        rawGapMs: 1000,
      },
    ]);
    expect(analysis.pauseDurationMs).toBe(820);
  });

  it("does not label normal turn cadence as a pause", () => {
    const moves: TimedMove[] = [
      { index: 0, move: "R", tMs: 0 },
      { index: 1, move: "U", tMs: 400 },
    ];
    expect(analyzeSolveTiming(moves).pauses).toEqual([]);
  });
});
