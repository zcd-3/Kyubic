import { describe, expect, it } from "vitest";
import {
  applyBldKnowledgeFeedback,
  applyBldKnowledgeFeedbackBatch,
  createBldKnowledgeCard,
  getBldCandidateAverageNeedScore,
  getBldFamiliarity,
  getBldNeedScore,
  normalizeBldKnowledgeCard,
  settleBldKnowledgeCards,
} from "./bldMemory";

describe("BLD knowledge cards", () => {
  it("creates a new card at zero familiarity", () => {
    const card = createBldKnowledgeCard("mnemonic", "AB");

    expect(card).toEqual({
      version: 1,
      id: "mnemonic:AB",
      itemType: "mnemonic",
      itemKey: "AB",
      familiarity: 0,
      exposureCount: 0,
      issueCount: 0,
      lastSeenAt: null,
      lastIssueAt: null,
    });
    expect(getBldFamiliarity(card)).toBe(0);
    expect(normalizeBldKnowledgeCard(card)).toEqual(card);
  });

  it("applies the three EMA feedback levels and updates counters", () => {
    const base = {
      ...createBldKnowledgeCard("formula", "edge|UF|UR|UB"),
      familiarity: 0.8,
      exposureCount: 3,
      issueCount: 1,
      lastSeenAt: 10,
      lastIssueAt: 10,
    };

    expect(applyBldKnowledgeFeedback(
      base,
      base.itemType,
      base.itemKey,
      "normal",
      20,
    )).toMatchObject({
      familiarity: 0.81,
      exposureCount: 4,
      issueCount: 1,
      lastSeenAt: 20,
      lastIssueAt: 10,
    });
    const hesitated = applyBldKnowledgeFeedback(
      base,
      base.itemType,
      base.itemKey,
      "hesitated",
      20,
    );
    expect(hesitated.familiarity).toBeCloseTo(0.6);
    expect(hesitated).toMatchObject({ issueCount: 2, lastIssueAt: 20 });
    expect(applyBldKnowledgeFeedback(
      base,
      base.itemType,
      base.itemKey,
      "forgotten",
      20,
    )).toMatchObject({ familiarity: 0.4, issueCount: 2, lastIssueAt: 20 });
  });

  it("normalizes damaged metrics without accepting an invalid identity", () => {
    expect(normalizeBldKnowledgeCard({
      ...createBldKnowledgeCard("mnemonic", "AB"),
      familiarity: 4,
      exposureCount: 2.8,
      issueCount: 9,
      lastSeenAt: -1,
      lastIssueAt: Number.NaN,
    })).toEqual({
      ...createBldKnowledgeCard("mnemonic", "AB"),
      familiarity: 1,
      exposureCount: 2,
      issueCount: 2,
    });
    expect(normalizeBldKnowledgeCard({
      version: 1,
      id: "mnemonic:AB",
      itemType: "mnemonic",
      itemKey: "AB",
      reps: 99,
      stability: 99,
      dueAt: "2026-08-31T00:00:00.000Z",
    })).toEqual(createBldKnowledgeCard("mnemonic", "AB"));
    expect(normalizeBldKnowledgeCard({
      ...createBldKnowledgeCard("mnemonic", "AB"),
      id: "mnemonic:CD",
    })).toBeNull();
  });

  it("deduplicates a batch and applies only its strongest feedback", () => {
    const cards = applyBldKnowledgeFeedbackBatch([], [
      { itemType: "mnemonic", itemKey: "AB", feedback: "normal" },
      { itemType: "mnemonic", itemKey: "AB", feedback: "forgotten" },
      { itemType: "mnemonic", itemKey: "AB", feedback: "hesitated" },
    ], 30);

    expect(cards).toEqual([{
      ...createBldKnowledgeCard("mnemonic", "AB"),
      exposureCount: 1,
      issueCount: 1,
      lastSeenAt: 30,
      lastIssueAt: 30,
    }]);
  });

  it("combines familiarity, newness, time and recent-repeat need", () => {
    const now = Date.UTC(2026, 7, 31);
    expect(getBldNeedScore(null, [], now)).toBe(1.15);

    const established = {
      ...createBldKnowledgeCard("mnemonic", "AB"),
      familiarity: 0.8,
      exposureCount: 3,
      lastSeenAt: now - 31 * 86_400_000,
    };

    expect(getBldNeedScore(established, [], now)).toBeCloseTo(0.35);
    expect(getBldNeedScore(established, [0, 1, 1, 4, 8], now))
      .toBeCloseTo(0.05);
  });

  it("settles a completed solve once per card with explicit issues winning", () => {
    const cards = settleBldKnowledgeCards([], [
      "mnemonic:AB",
      "mnemonic:AB",
      "formula:edge|UF|UR|UB",
    ], "completed", [{
      cardId: "formula:edge|UF|UR|UB",
      feedback: "hesitated",
    }], 40);

    expect(cards).toEqual([
      {
        ...createBldKnowledgeCard("mnemonic", "AB"),
        familiarity: 0.05,
        exposureCount: 1,
        lastSeenAt: 40,
      },
      {
        ...createBldKnowledgeCard("formula", "edge|UF|UR|UB"),
        exposureCount: 1,
        issueCount: 1,
        lastSeenAt: 40,
        lastIssueAt: 40,
      },
    ]);
  });

  it("counts every DNF exposure but only explicit issues change familiarity", () => {
    const normal = {
      ...createBldKnowledgeCard("mnemonic", "AB"),
      familiarity: 0.8,
      exposureCount: 3,
      lastSeenAt: 10,
    };
    const forgotten = {
      ...createBldKnowledgeCard("mnemonic", "CD"),
      familiarity: 0.8,
      exposureCount: 3,
      lastSeenAt: 10,
    };

    const cards = settleBldKnowledgeCards(
      [normal, forgotten],
      [normal.id, forgotten.id],
      "dnf",
      [{ cardId: forgotten.id, feedback: "forgotten" }],
      50,
    );

    expect(cards.find(({ id }) => id === normal.id)).toMatchObject({
      familiarity: 0.8,
      exposureCount: 4,
      issueCount: 0,
      lastSeenAt: 50,
    });
    expect(cards.find(({ id }) => id === forgotten.id)).toMatchObject({
      familiarity: 0.4,
      exposureCount: 4,
      issueCount: 1,
      lastSeenAt: 50,
      lastIssueAt: 50,
    });
  });

  it("averages unique card need instead of rewarding longer codes", () => {
    const now = Date.UTC(2026, 7, 31);
    const established = {
      ...createBldKnowledgeCard("mnemonic", "AB"),
      familiarity: 0.8,
      exposureCount: 3,
      lastSeenAt: now - 31 * 86_400_000,
    };

    expect(getBldCandidateAverageNeedScore(
      [established.id, established.id],
      [established],
      [],
      now,
    )).toBeCloseTo(0.35);
    expect(getBldCandidateAverageNeedScore(
      [established.id, "mnemonic:CD"],
      [established],
      [],
      now,
    )).toBeCloseTo((0.35 + 1.15) / 2);
    expect(getBldCandidateAverageNeedScore(
      [established.id],
      [established],
      [[established.id]],
      now,
    )).toBeCloseTo(0.15);
  });
});
