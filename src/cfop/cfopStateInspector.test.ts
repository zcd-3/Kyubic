import { describe, expect, it } from "vitest";
import { puzzles } from "cubing/puzzles";
import { WHITE_CROSS_FRAME } from "./cfopFrame";
import { inspectCfopState } from "./cfopStateInspector";

describe("inspectCfopState", () => {
  it.each(["x", "x2", "y", "z'"])(
    "recognizes a solved cube after the whole-cube rotation %s",
    async (rotation) => {
      const kpuzzle = await puzzles["3x3x3"].kpuzzle();
      const snapshot = inspectCfopState(
        kpuzzle.defaultPattern().applyAlg(rotation),
        WHITE_CROSS_FRAME,
      );

      expect(snapshot).toMatchObject({
        crossComplete: true,
        solvedF2LSlots: [
          "front-right",
          "back-right",
          "back-left",
          "front-left",
        ],
        ollComplete: true,
        solved: true,
      });
    },
  );
});
