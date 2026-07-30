import cubeSolver from "cube-solver";
import { describe, expect, it } from "vitest";
import { puzzles } from "cubing/puzzles";
import { YELLOW_CROSS_FRAME } from "../cfop/cfopFrame";
import { inspectCfopState } from "../cfop/cfopStateInspector";
import {
  countHtmMoves,
  orientAlgForCrossColor,
  orientScrambleForCrossColor,
  viewerSetupAlg,
  viewerSlotIdForCrossColor,
} from "./cubeSolverOrientationAdapter";

describe("cube solver orientation adapter", () => {
  it("maps a white-bottom scramble into the solver bottom frame", async () => {
    const scramble = "R U F2 L D B";
    const oriented = orientScrambleForCrossColor(scramble, "white");
    const solution = cubeSolver.solve(oriented, "cross");
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const pattern = kpuzzle
      .defaultPattern()
      .applyAlg(`${oriented} ${solution}`);

    expect(
      inspectCfopState(pattern, YELLOW_CROSS_FRAME).crossComplete,
    ).toBe(true);
    expect(viewerSetupAlg(oriented, "white")).toBe(`x2 ${oriented}`);
  });

  it("counts double turns as one HTM move", () => {
    expect(countHtmMoves("R2 U F'")).toBe(3);
    expect(countHtmMoves("")).toBe(0);
  });

  it("conjugates a recorded algorithm into the white-bottom x2 frame", () => {
    expect(
      orientAlgForCrossColor(
        "U D F B R L M E E' E2 S S' x y z'",
        "white",
      ),
    ).toBe("D U B F R L M E' E E2 S' S x y' z");
    expect(orientAlgForCrossColor("R U", "yellow")).toBe("R U");
  });

  it("maps solver XCross slots into the displayed cross-color frame", () => {
    expect(
      viewerSlotIdForCrossColor("front-left", "white"),
    ).toBe("back-left");
    expect(
      viewerSlotIdForCrossColor("back-right", "white"),
    ).toBe("front-right");
    expect(
      viewerSlotIdForCrossColor("front-left", "yellow"),
    ).toBe("front-left");
  });
});
