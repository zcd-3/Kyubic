import { describe, expect, it } from "vitest";
import type { TimedMove } from "../types/moves";
import {
  buildReplaySegments,
  findMoveIndexByTime,
  findReplayMoveIndexByTime,
  formatTime,
  formatTps,
  getReplayCumulativeTimeMs,
  realTimeToCubingTime,
} from "./replayUtils";

const moves: TimedMove[] = [
  { index: 0, move: "R", tMs: 0 },
  { index: 1, move: "U'", tMs: 500 },
  { index: 2, move: "F2", tMs: 900 },
];

const indexer = {
  indexToMoveStartTimestamp: (index: number) => index * 1000,
  moveDuration: () => 1000,
};

describe("replayUtils", () => {
  it("builds short visual windows while preserving real pauses", () => {
    const segments = buildReplaySegments(moves, indexer);
    expect(segments[0]).toMatchObject({
      realVisualStartMs: 0,
      realEndMs: 180,
      cubingStartMs: 0,
      cubingEndMs: 1000,
    });
    expect(segments[1]).toMatchObject({
      realVisualStartMs: 320,
      realEndMs: 500,
      cubingStartMs: 1000,
      cubingEndMs: 2000,
    });
  });

  it("maps both forward and backward seeks to cubing time", () => {
    const segments = buildReplaySegments(moves, indexer);
    expect(realTimeToCubingTime(0, segments)).toBe(0);
    expect(realTimeToCubingTime(90, segments)).toBe(500);
    expect(realTimeToCubingTime(180, segments)).toBe(1000);
    expect(realTimeToCubingTime(410, segments)).toBe(1500);
    expect(realTimeToCubingTime(700, segments)).toBe(2000);
    expect(realTimeToCubingTime(410, segments)).toBe(1500);
  });

  it("gives duplicate t=0 moves visible sequential windows", () => {
    const duplicateMoves = [
      moves[0],
      { index: 1, move: "U", tMs: 0 },
    ];
    const segments = buildReplaySegments(duplicateMoves, indexer);
    expect(segments[0]).toMatchObject({
      realVisualStartMs: 0,
      realEndMs: 180,
    });
    expect(segments[1]).toMatchObject({
      realVisualStartMs: 180,
      realEndMs: 360,
    });
    expect(realTimeToCubingTime(0, segments)).toBe(0);
    expect(realTimeToCubingTime(180, segments)).toBe(1000);
    expect(realTimeToCubingTime(360, segments)).toBe(2000);
    expect(findReplayMoveIndexByTime(segments, 0)).toBe(0);
    expect(findReplayMoveIndexByTime(segments, 180)).toBe(1);
    expect(findMoveIndexByTime(duplicateMoves, 0)).toBe(1);
  });

  it("finds the active move around timestamp boundaries", () => {
    expect(findMoveIndexByTime(moves, -1)).toBe(-1);
    expect(findMoveIndexByTime(moves, 499)).toBe(0);
    expect(findMoveIndexByTime(moves, 500)).toBe(1);
  });

  it("formats TPS from total time and handles empty stages", () => {
    expect(formatTps(10, 2000)).toBe("5.00");
    expect(formatTps(0, 2000)).toBe("—");
    expect(formatTps(10, 0)).toBe("—");
  });

  it("formats times of at least one minute with a minute unit", () => {
    expect(formatTime(59_990)).toBe("59.99s");
    expect(formatTime(60_000)).toBe("1m 00.00s");
    expect(formatTime(125_670)).toBe("2m 05.67s");
    expect(formatTime(65_678, 3)).toBe("1m 05.678s");
  });

  it("formats compact history times with the same rounding at a minute boundary", () => {
    expect(formatTime(59_994, 2, "clock")).toBe("59.99");
    expect(formatTime(59_995, 2, "clock")).toBe("1:00.00");
    expect(formatTime(125_670, 2, "clock")).toBe("2:05.67");
  });

  it("adds pre-solve inspection only to BLD cumulative time", () => {
    expect(
      getReplayCumulativeTimeMs(
        { method: "cfop", inspectionMs: 12_000 },
        2_500,
      ),
    ).toBe(2_500);
    expect(
      getReplayCumulativeTimeMs(
        { method: "bld", inspectionMs: 12_000 },
        2_500,
      ),
    ).toBe(14_500);
  });
});
