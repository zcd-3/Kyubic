import {
  formulaKey,
  type FormulaEntryV1,
  type MnemonicEntryV2,
} from "./bldLibraryTypes";
import {
  BLD_ADAPTIVE_MVP,
  getBldCandidateAverageNeedScore,
  type BldKnowledgeCardV1,
} from "./bldMemory";
import {
  parseBldTrainingCards,
  type BldTrainingCard,
} from "./bldTrainingCards";
import type { BldSettings, BldSolveCode } from "./bldTypes";
import type { BldRecommendationMode } from "./bldTypes";

export interface BldTrainingMaterialSnapshot {
  filledFormulaKeys: string[];
  filledMnemonicCodes: string[];
}

export interface BldRecommendationSnapshot extends BldTrainingMaterialSnapshot {
  formulaEnabled: boolean;
  mnemonicEnabled: boolean;
  knowledgeCards: BldKnowledgeCardV1[];
  recentSolveCardIds: string[][];
  scoredAt: number;
}

export function createBldRecommendationSnapshot(
  mode: BldRecommendationMode,
  formulas: readonly FormulaEntryV1[],
  mnemonics: readonly MnemonicEntryV2[],
  knowledgeCards: readonly BldKnowledgeCardV1[],
  recentSolveCardIds: readonly (readonly string[])[] = [],
  scoredAt = Date.now(),
): BldRecommendationSnapshot {
  return {
    formulaEnabled: mode === "adaptive",
    mnemonicEnabled: mode === "adaptive",
    knowledgeCards: knowledgeCards.map((card) => ({ ...card })),
    filledFormulaKeys: formulas.map(formulaKey),
    filledMnemonicCodes: mnemonics.map((entry) => entry.code),
    recentSolveCardIds: recentSolveCardIds
      .slice(0, BLD_ADAPTIVE_MVP.recentSolveCount)
      .map((ids) => [...new Set(ids)]),
    scoredAt,
  };
}

export function getBldRecommendationTrainingCards(
  code: BldSolveCode,
  settings: BldSettings,
  recommendation: BldTrainingMaterialSnapshot | null,
): BldTrainingCard[] {
  if (!recommendation) {
    return [];
  }
  return parseBldTrainingCards(
    code,
    settings,
    new Set(recommendation.filledFormulaKeys),
    new Set(recommendation.filledMnemonicCodes),
  );
}

export function scoreBldRecommendation(
  code: BldSolveCode,
  settings: BldSettings,
  recommendation: BldRecommendationSnapshot,
): number {
  const cards = getBldRecommendationTrainingCards(
    code,
    settings,
    recommendation,
  ).filter((card) =>
    card.itemType === "formula"
      ? recommendation.formulaEnabled
      : recommendation.mnemonicEnabled
  );
  return getBldCandidateAverageNeedScore(
    cards.map((card) => card.id),
    recommendation.knowledgeCards,
    recommendation.recentSolveCardIds,
    recommendation.scoredAt,
  );
}

export function selectWeightedCandidate(
  scores: readonly number[],
  random = Math.random,
): number {
  if (scores.length === 0) {
    return -1;
  }
  const weights = scores.map((score) =>
    1 + BLD_ADAPTIVE_MVP.weightedRandomMultiplier * Math.max(0, score)
  );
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

export function selectTopBldCandidate(
  scores: readonly number[],
  random = Math.random,
): number {
  if (scores.length === 0) {
    return -1;
  }
  const topCandidates = scores
    .map((score, index) => ({ score, index }))
    .sort((left, right) => right.score - left.score)
    .slice(0, BLD_ADAPTIVE_MVP.topK);
  return topCandidates[selectWeightedCandidate(
    topCandidates.map(({ score }) => score),
    random,
  )].index;
}
