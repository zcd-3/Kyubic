import { describe, expect, it } from "vitest";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import {
  formulaKey,
  type FormulaEntryV1,
} from "./bldLibraryTypes";
import { createBldKnowledgeCard } from "./bldMemory";
import {
  createBldRecommendationSnapshot,
  scoreBldRecommendation,
  selectTopBldCandidate,
  selectWeightedCandidate,
  type BldRecommendationSnapshot,
} from "./bldRecommendation";
import { getBldCodeLength, type BldSolveCode } from "./bldTypes";
import { getBldGenerationStrategy } from "./bldScrambleWorker";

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

const NOW = Date.UTC(2026, 7, 31);

function snapshot(
  patch: Partial<BldRecommendationSnapshot> = {},
): BldRecommendationSnapshot {
  return {
    formulaEnabled: true,
    mnemonicEnabled: true,
    formulaWeight: 50,
    mnemonicWeight: 50,
    knowledgeCards: [],
    filledFormulaKeys: [],
    filledMnemonicCodes: [],
    recentSolveCardIds: [],
    scoredAt: NOW,
    ...patch,
  };
}

function reviewedCard(
  itemType: "formula" | "mnemonic",
  itemKey: string,
  familiarity: number,
) {
  return {
    ...createBldKnowledgeCard(itemType, itemKey),
    familiarity,
    exposureCount: 3,
    lastSeenAt: NOW,
  };
}

describe("BLD recommendation scoring", () => {
  it("keeps formula IDs stable and target order significant", () => {
    expect(formulaKey(formula)).toBe("edge|UF|UR|UB");
    expect(formulaKey({
      ...formula,
      hardCode: ["UB", "UR"],
    })).toBe("edge|UF|UB|UR");
  });

  it("uses the displayed mnemonic code as its identity", () => {
    expect(scoreBldRecommendation(
      {
        ...code,
        edges: ["Y", "A"],
      },
      DEFAULT_BLD_SETTINGS,
      snapshot({
        formulaEnabled: false,
        knowledgeCards: [reviewedCard("mnemonic", "YA", 0.75)],
        filledMnemonicCodes: ["YA", "GH"],
      }),
    )).toBe(0.25);
  });

  it("scores only complete edge and corner pairs", () => {
    expect(scoreBldRecommendation(
      {
        ...code,
        edgeTargets: ["UR", "UB", "UL"],
        edges: ["Y", "A", "Z"],
        cornerTargets: ["UBL", "DRF", "DFL"],
        corners: ["C", "D", "E"],
      },
      DEFAULT_BLD_SETTINGS,
      snapshot({
        knowledgeCards: [
          reviewedCard("formula", "edge|UF|UR|UB", 0.8),
          reviewedCard("formula", "corner|UFR|UBL|DRF", 0.4),
          reviewedCard("mnemonic", "YA", 0.6),
          reviewedCard("mnemonic", "CD", 0.2),
        ],
        filledFormulaKeys: [
          "edge|UF|UR|UB",
          "corner|UFR|UBL|DRF",
        ],
        filledMnemonicCodes: ["YA", "CD", "ZE"],
      }),
    )).toBeCloseTo(0.5);
  });

  it("combines formula and mnemonic weakness without making them exclusive", () => {
    const reviewedFormula = {
      ...createBldKnowledgeCard("formula", "edge|UF|UR|UB"),
      familiarity: 0.5,
      exposureCount: 1,
      lastSeenAt: Date.UTC(2026, 7, 31),
    };
    const snapshot = createBldRecommendationSnapshot(
      "adaptive",
      [formula],
      [{ version: 2, code: "AB", word: "测试" }],
      [reviewedFormula],
      [],
      NOW,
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

  it("applies the configured formula and mnemonic weight ratio", () => {
    const formulaCard = reviewedCard(
      "formula",
      "edge|UF|UR|UB",
      0.8,
    );
    const mnemonicCard = reviewedCard("mnemonic", "AB", 0.2);
    const formulaOnly = createBldRecommendationSnapshot(
      "adaptive",
      [formula],
      [{ version: 2, code: "AB", word: "测试" }],
      [formulaCard, mnemonicCard],
      [],
      NOW,
      100,
    );
    const mnemonicOnly = createBldRecommendationSnapshot(
      "adaptive",
      [formula],
      [{ version: 2, code: "AB", word: "测试" }],
      [formulaCard, mnemonicCard],
      [],
      NOW,
      0,
    );

    expect(scoreBldRecommendation(code, DEFAULT_BLD_SETTINGS, formulaOnly))
      .toBeCloseTo(0.2);
    expect(scoreBldRecommendation(code, DEFAULT_BLD_SETTINGS, mnemonicOnly))
      .toBeCloseTo(0.8);
  });

  it("keeps empty formula material enabled as unfamiliar training cards", () => {
    const snapshot = createBldRecommendationSnapshot(
      "adaptive",
      [],
      [],
      [],
      [],
      NOW,
    );

    expect(snapshot).toMatchObject({
      formulaEnabled: true,
      mnemonicEnabled: true,
      knowledgeCards: [],
      filledFormulaKeys: [],
    });
    expect(scoreBldRecommendation(
      code,
      DEFAULT_BLD_SETTINGS,
      snapshot!,
    )).toBe(1.15);
  });

  it("treats a missing mnemonic as zero familiarity", () => {
    const snapshot = createBldRecommendationSnapshot(
      "adaptive",
      [],
      [],
      [],
      [],
      NOW,
    );

    expect(snapshot.formulaEnabled).toBe(true);
    expect(snapshot.mnemonicEnabled).toBe(true);
    expect(
      scoreBldRecommendation(code, DEFAULT_BLD_SETTINGS, snapshot!),
    ).toBe(1.15);
  });

  it("scores both floating-position child formulas and keeps unfilled card state", () => {
    const firstKey = "edge|UF|UR|UB";
    const secondKey = "edge|UF|UB|UL";
    const snapshot = createBldRecommendationSnapshot(
      "adaptive",
      [formula],
      [],
      [
        reviewedCard("formula", firstKey, 0.8),
        reviewedCard("formula", secondKey, 0.2),
      ],
      [],
      NOW,
    );

    expect(scoreBldRecommendation(
      {
        ...code,
        edgeTargets: ["UR", "UL"],
        edges: ["G", "C"],
      },
      DEFAULT_BLD_SETTINGS,
      snapshot!,
    )).toBeCloseTo(((0.2 + 0.8) / 2 + 1.15) / 2);
  });

  it("uses weakness as a bias while retaining randomness", () => {
    expect(selectWeightedCandidate([0, 1], () => 0)).toBe(0);
    expect(selectWeightedCandidate([0, 1], () => 0.2)).toBe(1);
  });

  it("weights only the Top 10 and does not always select the first", () => {
    const scores = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

    expect(selectTopBldCandidate(scores, () => 0)).toBe(0);
    expect(selectTopBldCandidate(scores, () => 0.999)).toBe(9);
    expect(selectTopBldCandidate(scores, () => 0.5)).toBeLessThan(10);
  });
});

describe("BLD Random generation baseline", () => {
  it("uses one candidate for unrestricted random generation", () => {
    expect(getBldGenerationStrategy(13, null)).toEqual({
      candidateCount: 1,
      constrained: false,
    });
  });

  it("keeps limits below 13 on the constrained path", () => {
    expect(getBldGenerationStrategy(12, null)).toMatchObject({
      candidateCount: 1,
      constrained: true,
    });
    expect(getBldGenerationStrategy(13, {
      ...snapshot(),
      mnemonicEnabled: false,
    })).toMatchObject({
      candidateCount: 64,
      constrained: false,
    });
  });
});

describe("BLD code length", () => {
  it("counts the edge and corner odd tails as one parity code", () => {
    expect(getBldCodeLength({
      ...code,
      edgeTargets: ["UR", "UB", "UL"],
      cornerTargets: ["URB"],
      edges: ["A", "B", "C"],
      corners: ["D"],
    })).toBe(2);
  });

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
