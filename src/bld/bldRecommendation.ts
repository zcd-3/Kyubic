import {
  formulaKey,
  type FormulaEntryV1,
  type FormulaType,
  type MnemonicEntryV1,
} from "./bldLibraryTypes";
import {
  bldReviewCardId,
  getBldFamiliarity,
  type BldReviewCardV1,
} from "./bldMemory";
import type { BldSettingsV2, BldSolveCode } from "./bldTypes";

export interface BldRecommendationSettings {
  formulaEnabled: boolean;
  mnemonicEnabled: boolean;
}

export interface BldRecommendationSnapshot {
  formulaWeakness: Record<string, number> | null;
  mnemonicWeakness: Record<string, number> | null;
}

function weakness(
  cards: ReadonlyMap<string, BldReviewCardV1>,
  itemType: "formula" | "mnemonic",
  itemKey: string,
  now: Date,
): number {
  return 1 - getBldFamiliarity(
    cards.get(bldReviewCardId(itemType, itemKey)),
    now,
  ) / 100;
}

export function createBldRecommendationSnapshot(
  recommendation: BldRecommendationSettings,
  formulas: readonly FormulaEntryV1[],
  mnemonics: readonly MnemonicEntryV1[],
  reviewCards: readonly BldReviewCardV1[],
  now = new Date(),
): BldRecommendationSnapshot | null {
  const cards = new Map(reviewCards.map((card) => [card.id, card]));
  const formulaWeakness = recommendation.formulaEnabled && formulas.length > 0
    ? Object.fromEntries(
        formulas.map((entry) => {
          const key = formulaKey(entry);
          return [key, weakness(cards, "formula", key, now)];
        }),
      )
    : null;
  const mnemonicWeakness = recommendation.mnemonicEnabled
    ? Object.fromEntries(
        mnemonics.map((entry) => [
          entry.code,
          weakness(cards, "mnemonic", entry.code, now),
        ]),
      )
    : null;
  if (formulaWeakness === null && mnemonicWeakness === null) {
    return null;
  }
  return { formulaWeakness, mnemonicWeakness };
}

function scorePairs(
  type: FormulaType,
  letters: readonly string[],
  targets: readonly string[],
  buffer: string,
  recommendation: BldRecommendationSnapshot,
): { total: number; slots: number } {
  let total = 0;
  let slots = 0;
  for (let index = 0; index + 1 < letters.length; index += 2) {
    if (recommendation.formulaWeakness) {
      slots += 1;
      const key = [
        type,
        buffer,
        targets[index],
        targets[index + 1],
      ].join("|");
      total += recommendation.formulaWeakness[key] ?? 0;
    }
    if (recommendation.mnemonicWeakness) {
      slots += 1;
      total += recommendation.mnemonicWeakness[
        `${letters[index]}${letters[index + 1]}`
      ] ?? 1;
    }
  }
  return { total, slots };
}

export function scoreBldRecommendation(
  code: BldSolveCode,
  settings: BldSettingsV2,
  recommendation: BldRecommendationSnapshot,
): number {
  const edges = scorePairs(
    "edge",
    code.edges,
    code.edgeTargets,
    settings.edgeBuffer,
    recommendation,
  );
  const corners = scorePairs(
    "corner",
    code.corners,
    code.cornerTargets,
    settings.cornerBuffer,
    recommendation,
  );
  const slots = edges.slots + corners.slots;
  return slots === 0 ? 0 : (edges.total + corners.total) / slots;
}

export function selectWeightedCandidate(
  scores: readonly number[],
  random = Math.random,
): number {
  if (scores.length === 0) {
    return -1;
  }
  const weights = scores.map((score) => 1 + 4 * Math.max(0, score));
  const target = random() * weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = 0;
  for (let index = 0; index < weights.length; index += 1) {
    cursor += weights[index];
    if (target < cursor) {
      return index;
    }
  }
  return weights.length - 1;
}
