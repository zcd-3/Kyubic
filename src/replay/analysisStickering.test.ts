import { describe, expect, it } from "vitest";
import type { AnalysisCandidate } from "../analysis/analysisTypes";
import {
  createKeyPieceStickeringMask,
  FULL_ANALYSIS_STICKERING_MASK,
} from "./analysisStickering";

function candidate(
  overrides: Partial<AnalysisCandidate> = {},
): AnalysisCandidate {
  return {
    id: "candidate",
    kind: "cross",
    crossColor: "white",
    setupAlg: "",
    solutionAlg: "",
    moveCount: 0,
    ...overrides,
  };
}

describe("analysis stickering", () => {
  it("restores every piece for the full-cube mode", () => {
    expect(FULL_ANALYSIS_STICKERING_MASK).toBe(
      "EDGES:------------,CORNERS:--------,CENTERS:------",
    );
  });

  it("highlights the white center and four white Cross edges", () => {
    expect(createKeyPieceStickeringMask(candidate())).toBe(
      "EDGES:----IIIIIIII,CORNERS:IIIIIIII,CENTERS:-----I",
    );
  });

  it("highlights the yellow center and four yellow Cross edges", () => {
    expect(
      createKeyPieceStickeringMask(
        candidate({ crossColor: "yellow" }),
      ),
    ).toBe(
      "EDGES:IIII----IIII,CORNERS:IIIIIIII,CENTERS:I-----",
    );
  });

  it("adds the selected F2L pair for a white XCross", () => {
    expect(
      createKeyPieceStickeringMask(
        candidate({
          kind: "xcross",
          slotId: "front-left",
        }),
      ),
    ).toBe(
      "EDGES:----IIIII-II,CORNERS:III-IIII,CENTERS:-----I",
    );
  });

  it("adds the selected F2L pair for a yellow XCross", () => {
    expect(
      createKeyPieceStickeringMask(
        candidate({
          kind: "xcross",
          crossColor: "yellow",
          slotId: "back-right",
        }),
      ),
    ).toBe(
      "EDGES:IIII----II-I,CORNERS:IIIIIII-,CENTERS:I-----",
    );
  });
});
