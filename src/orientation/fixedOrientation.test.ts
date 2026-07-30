import { describe, expect, it } from "vitest";
import {
  allFixedOrientations,
  isValidFixedOrientation,
  resolveFixedOrientation,
  validFrontColors,
} from "./fixedOrientation";
import { CUBE_COLORS } from "../bld/bldTypes";

describe("fixed orientation", () => {
  it("enumerates the 24 legal cube orientations", () => {
    const orientations = allFixedOrientations();
    expect(orientations).toHaveLength(24);
    expect(
      new Set(
        orientations.map(
          (orientation) => `${orientation.up}|${orientation.front}`,
        ),
      ).size,
    ).toBe(24);
  });

  it("keeps white-up green-front as identity", () => {
    const orientation = resolveFixedOrientation({
      up: "white",
      front: "green",
    });
    expect(orientation.rotationAlg).toBe("");
    expect(orientation.deviceFaceToLogicalFace).toEqual({
      U: "U",
      L: "L",
      F: "F",
      R: "R",
      B: "B",
      D: "D",
    });
  });

  it("maps yellow-up blue-front into the selected logical frame", () => {
    const orientation = resolveFixedOrientation({
      up: "yellow",
      front: "blue",
    });
    expect(orientation.deviceFaceToLogicalFace.D).toBe("U");
    expect(orientation.deviceFaceToLogicalFace.B).toBe("F");
    expect(orientation.logicalFaceColors.U).toBe("yellow");
    expect(orientation.logicalFaceColors.F).toBe("blue");
  });

  it("allows exactly four front colors per up color", () => {
    for (const up of CUBE_COLORS) {
      expect(validFrontColors(up)).toHaveLength(4);
    }
    expect(
      isValidFixedOrientation({ up: "white", front: "yellow" }),
    ).toBe(false);
  });
});
