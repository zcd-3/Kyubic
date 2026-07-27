import { describe, expect, it } from "vitest";
import {
  normalizeNotation,
  parseRecordedMoves,
} from "../domain/parseRecordedMoves";

describe("parseRecordedMoves", () => {
  it("parses timestamped moves and preserves 180-degree direction", () => {
    const moves = parseRecordedMoves(
      "z2[0] F'[0] L2[279] B2'[11338] x[26375]",
    );

    expect(
      moves.map(({ notation, timestampMs }) => ({
        notation,
        timestampMs,
      })),
    ).toEqual([
      { notation: "z2", timestampMs: 0 },
      { notation: "F'", timestampMs: 0 },
      { notation: "L2", timestampMs: 279 },
      { notation: "B2'", timestampMs: 11338 },
      { notation: "x", timestampMs: 26375 },
    ]);
  });

  it("keeps rotations and slice moves intact", () => {
    expect(["x", "x'", "x2", "y", "z2", "M", "M'", "M2"].map(
      normalizeNotation,
    )).toEqual(["x", "x'", "x2", "y", "z2", "M", "M'", "M2"]);
  });

  it("rejects malformed and descending timestamps", () => {
    expect(() => parseRecordedMoves("R U[10]")).toThrow(
      "无法解析第 1 个转动",
    );
    expect(() => parseRecordedMoves("R[20] U[10]")).toThrow(
      "转动时间戳不是单调递增",
    );
  });
});
