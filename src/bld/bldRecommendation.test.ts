import { describe, expect, it } from "vitest";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import type { FormulaEntryV1 } from "./bldLibraryTypes";
import { reviewBldCard } from "./bldMemory";
import {
  createBldRecommendationSnapshot,
  scoreBldRecommendation,
  selectWeightedCandidate,
} from "./bldRecommendation";
import { getBldCodeLength, type BldSolveCode } from "./bldTypes";

const FSRS_PARAMETERS = {
  requestRetention: 0.9,
  maximumIntervalDays: 36500,
};

const formula: FormulaEntryV1 = {
  version: 1,
  type: "edge",
  buffer: "UF",
  hardCode: ["UR", "UB"],
  algorithm: "R U R' U'",
  commutator: "[R,U]",
};

const code: BldSolveCode = {
  version: 2,
  scheme: "chichu",
  edgeTargets: ["UR", "UB"],
  cornerTargets: [],
  edges: ["A", "B"],
  corners: [],
  display: { edges: "AB", corners: "已复原" },
};

describe("BLD recommendation scoring", () => {
  it("combines formula and mnemonic weakness without making them exclusive", () => {
    const now = new Date("2026-08-31T00:00:00.000Z");
    const reviewedFormula = reviewBldCard(
      null,
      "formula",
      "edge|UF|UR|UB",
      "good",
      FSRS_PARAMETERS,
      now,
    );
    const snapshot = createBldRecommendationSnapshot(
      { formulaEnabled: true, mnemonicEnabled: true },
      [formula],
      [{ version: 2, code: "AB", word: "测试" }],
      [reviewedFormula],
      now,
    );

    expect(snapshot).not.toBeNull();
    const score = scoreBldRecommendation(
      code,
      DEFAULT_BLD_SETTINGS,
      snapshot!,
    );
    expect(score).toBeGreaterThan(0.5);
    expect(score).toBeLessThan(1);
  });

  it("returns no recommendation for an empty formula-only library", () => {
    expect(
      createBldRecommendationSnapshot(
        { formulaEnabled: true, mnemonicEnabled: false },
        [],
        [],
        [],
      ),
    ).toBeNull();
  });

  it("treats a missing mnemonic as zero familiarity", () => {
    const snapshot = createBldRecommendationSnapshot(
      { formulaEnabled: false, mnemonicEnabled: true },
      [],
      [],
      [],
    );

    expect(snapshot?.formulaWeakness).toBeNull();
    expect(snapshot?.mnemonicWeakness).toEqual({});
    expect(
      scoreBldRecommendation(code, DEFAULT_BLD_SETTINGS, snapshot!),
    ).toBe(1);
  });

  it("uses weakness as a bias while retaining randomness", () => {
    expect(selectWeightedCandidate([0, 1], () => 0)).toBe(0);
    expect(selectWeightedCandidate([0, 1], () => 0.2)).toBe(1);
  });
});

describe("BLD code length", () => {
  it("counts two-letter code units, with an 8 + 5 maximum of 13", () => {
    expect(getBldCodeLength({
      ...code,
      edgeTargets: Array.from({ length: 16 }, () => "UR" as const),
      cornerTargets: Array.from({ length: 10 }, () => "URB" as const),
      edges: Array.from({ length: 16 }, () => "A"),
      corners: Array.from({ length: 10 }, () => "B"),
    })).toBe(13);
  });
});
