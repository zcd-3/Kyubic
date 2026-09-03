import { describe, expect, it } from "vitest";
import {
  getBldFamiliarity,
  normalizeBldReviewCard,
  reviewBldCard,
} from "./bldMemory";

const FSRS_PARAMETERS = {
  requestRetention: 0.9,
  maximumIntervalDays: 36500,
};

describe("BLD FSRS memory", () => {
  it("creates a review card and derives familiarity from retrievability", () => {
    const now = new Date("2026-08-31T00:00:00.000Z");
    const card = reviewBldCard(
      null,
      "mnemonic",
      "AB",
      "good",
      FSRS_PARAMETERS,
      now,
    );

    expect(card).toMatchObject({
      id: "mnemonic:AB",
      itemType: "mnemonic",
      itemKey: "AB",
      reps: 1,
    });
    expect(getBldFamiliarity(card, now)).toBeGreaterThan(0);
    expect(getBldFamiliarity(card, now)).toBeLessThan(100);
    expect(normalizeBldReviewCard(card)).toEqual(card);
  });

  it("treats an unreviewed item as unfamiliar", () => {
    expect(getBldFamiliarity(undefined)).toBe(0);
  });

  it("orders first ratings from forgotten to easy", () => {
    const now = new Date("2026-08-31T00:00:00.000Z");
    const scores = (["again", "hard", "good", "easy"] as const).map(
      (rating) =>
        getBldFamiliarity(
          reviewBldCard(
            null,
            "mnemonic",
            "AB",
            rating,
            FSRS_PARAMETERS,
            now,
          ),
          now,
        ),
    );

    expect(scores[0]).toBeLessThan(scores[1]);
    expect(scores[1]).toBeLessThan(scores[2]);
    expect(scores[2]).toBeLessThan(scores[3]);
  });

  it("honors the configured maximum interval", () => {
    const card = reviewBldCard(
      null,
      "mnemonic",
      "AB",
      "easy",
      { ...FSRS_PARAMETERS, maximumIntervalDays: 1 },
      new Date("2026-08-31T00:00:00.000Z"),
    );

    expect(card.scheduledDays).toBeLessThanOrEqual(1);
  });
});
