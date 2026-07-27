import { describe, expect, it } from "vitest";
import {
  buildReplaySegments,
  realTimeToCubingTime,
} from "../domain/timeline";
import type { TimedMove } from "../domain/replayTypes";

const indexer = {
  indexToMoveStartTimestamp: (index: number) => index * 1000,
  moveDuration: () => 1000,
};

describe("replay timeline", () => {
  it("keeps long pauses static and animates in a short final window", () => {
    const moves: TimedMove[] = [
      { index: 0, notation: "R", timestampMs: 100 },
      { index: 1, notation: "U", timestampMs: 900 },
    ];
    const segments = buildReplaySegments(moves, indexer);

    expect(segments[1].realVisualStartMs).toBe(720);
    expect(realTimeToCubingTime(100, segments)).toBe(1000);
    expect(realTimeToCubingTime(500, segments)).toBe(1000);
    expect(realTimeToCubingTime(810, segments)).toBe(1500);
    expect(realTimeToCubingTime(900, segments)).toBe(2000);
  });

  it("completes every move with duplicate timestamps immediately", () => {
    const moves: TimedMove[] = [
      { index: 0, notation: "z2", timestampMs: 0 },
      { index: 1, notation: "F'", timestampMs: 0 },
      { index: 2, notation: "R'", timestampMs: 1000 },
      { index: 3, notation: "x", timestampMs: 1000 },
    ];
    const segments = buildReplaySegments(moves, indexer);

    expect(realTimeToCubingTime(0, segments)).toBe(2000);
    expect(realTimeToCubingTime(999, segments)).toBeCloseTo(2994.444);
    expect(realTimeToCubingTime(1000, segments)).toBe(4000);
    expect(segments.at(-1)?.realEndMs).toBe(1000);
  });
});
