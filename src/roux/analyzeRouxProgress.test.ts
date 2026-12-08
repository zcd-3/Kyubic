import { puzzles } from "cubing/puzzles";
import { beforeAll, describe, expect, it } from "vitest";
import type { CubeState } from "../cube/cubeTypes";
import { allFixedOrientations } from "../orientation/fixedOrientation";
import type { TimedMove } from "../types/moves";
import { analyzeRouxProgress } from "./analyzeRouxProgress";
import { ROUX_STEP_ORDER } from "./rouxTypes";

const SCRAMBLE = "L' R B R' L R U2 R' U' R U' R U L2 U";
const SOLUTION = "U' L2 U' R2 R U R' U R U2 R' M U' M'";

function timedMoves(alg: string): TimedMove[] {
  return alg.split(" ").map((move, index) => ({ move, index, tMs: index * 300 }));
}

describe("Roux progress", () => {
  let solved: CubeState;
  beforeAll(async () => {
    solved = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  });

  it.each(allFixedOrientations())(
    "finds all four boundaries with $up up and $front front",
    ({ rotationAlg, logicalFaceColors }) => {
      const initial = solved.applyAlg(rotationAlg).applyAlg(SCRAMBLE);
      const result = analyzeRouxProgress(initial, timedMoves(SOLUTION));

      expect(result.colors).toEqual({
        bottom: logicalFaceColors.D,
        firstBlockSide: logicalFaceColors.L,
      });
      expect(result.milestones.map((step) => step.stepId)).toEqual(ROUX_STEP_ORDER);
      expect(result.milestones.map((step) => step.completedAtMoveIndex)).toEqual([0, 3, 10, 13]);
    },
  );

  it("detects prebuilt blocks and CMLL with moved M centers, AUF and a regrip", () => {
    const initial = solved.applyAlg("M U x y");
    const result = analyzeRouxProgress(initial, []);

    expect(result.colors).toEqual({ bottom: "yellow" });
    expect(result.milestones.map((step) => step.stepId)).toEqual(ROUX_STEP_ORDER.slice(0, 3));
    expect(result.milestones.every((step) => step.completionSource === "initial-state")).toBe(true);
  });

  it.each([
    "R U R' U R U2 R'",
    "R U R' U' R' F R2 U' R' U' R U R' F'",
  ])("requires both correct orientation and permutation for CMLL (%s)", (alg) => {
    const result = analyzeRouxProgress(solved.applyAlg(alg), []);

    expect(result.milestones.map((step) => step.stepId)).toEqual(ROUX_STEP_ORDER.slice(0, 2));
  });

  it("requires both same-bottom blocks to be intact together", () => {
    const initial = solved.applyAlg("M U M' R L");
    const result = analyzeRouxProgress(initial, timedMoves("L' L R'"));

    expect(result.milestones).toMatchObject([
      { stepId: "first-block", completedAtMoveIndex: -1 },
    ]);
    expect(result.colors).toEqual({ bottom: "yellow" });
  });
});
