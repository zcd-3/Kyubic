export const BLD_ADAPTIVE_MVP = {
  candidateCount: 64,
  topK: 10,
  recentSolveCount: 5,
  feedback: {
    normal: { alpha: 0.05, target: 1 },
    hesitated: { alpha: 0.25, target: 0 },
    forgotten: { alpha: 0.5, target: 0 },
  },
  newCardBonus: { under1Exposure: 0.15, under3Exposures: 0.05 },
  timeBonus: { after1Day: 0.03, after7Days: 0.08, after30Days: 0.15 },
  repeatPenalty: { previousSolve: 0.2, eachOtherRecentSolve: 0.05 },
  weightedRandomMultiplier: 4,
} as const;

export type BldKnowledgeItemType = "formula" | "mnemonic";
export type BldKnowledgeFeedback = "normal" | "hesitated" | "forgotten";

export interface BldKnowledgeCardV1 {
  version: 1;
  id: string;
  itemType: BldKnowledgeItemType;
  itemKey: string;
  familiarity: number;
  exposureCount: number;
  issueCount: number;
  lastSeenAt: number | null;
  lastIssueAt: number | null;
}

export interface BldKnowledgeFeedbackInput {
  itemType: BldKnowledgeItemType;
  itemKey: string;
  feedback: BldKnowledgeFeedback;
}

export interface BldKnowledgeIssue {
  cardId: string;
  feedback: Exclude<BldKnowledgeFeedback, "normal">;
}

export function bldKnowledgeCardId(
  itemType: BldKnowledgeItemType,
  itemKey: string,
): string {
  return `${itemType}:${itemKey}`;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function nonNegativeInteger(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
}

function timestamp(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export function createBldKnowledgeCard(
  itemType: BldKnowledgeItemType,
  itemKey: string,
): BldKnowledgeCardV1 {
  return {
    version: 1,
    id: bldKnowledgeCardId(itemType, itemKey),
    itemType,
    itemKey,
    familiarity: 0,
    exposureCount: 0,
    issueCount: 0,
    lastSeenAt: null,
    lastIssueAt: null,
  };
}

export function normalizeBldKnowledgeCard(
  value: unknown,
): BldKnowledgeCardV1 | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<BldKnowledgeCardV1>;
  if (
    candidate.version !== 1 ||
    (candidate.itemType !== "formula" && candidate.itemType !== "mnemonic") ||
    typeof candidate.itemKey !== "string" ||
    candidate.itemKey === "" ||
    candidate.id !== bldKnowledgeCardId(candidate.itemType, candidate.itemKey)
  ) {
    return null;
  }
  const exposureCount = nonNegativeInteger(candidate.exposureCount);
  const issueCount = Math.min(
    nonNegativeInteger(candidate.issueCount),
    exposureCount,
  );
  return {
    version: 1,
    id: candidate.id,
    itemType: candidate.itemType,
    itemKey: candidate.itemKey,
    familiarity: typeof candidate.familiarity === "number" &&
        Number.isFinite(candidate.familiarity)
      ? clamp(candidate.familiarity, 0, 1)
      : 0,
    exposureCount,
    issueCount,
    lastSeenAt: exposureCount > 0 ? timestamp(candidate.lastSeenAt) : null,
    lastIssueAt: issueCount > 0 ? timestamp(candidate.lastIssueAt) : null,
  };
}

export function applyBldKnowledgeFeedback(
  current: BldKnowledgeCardV1 | null | undefined,
  itemType: BldKnowledgeItemType,
  itemKey: string,
  feedback: BldKnowledgeFeedback,
  updatedAt = Date.now(),
): BldKnowledgeCardV1 {
  const id = bldKnowledgeCardId(itemType, itemKey);
  const normalized = normalizeBldKnowledgeCard(current);
  const base = normalized?.id === id
    ? normalized
    : createBldKnowledgeCard(itemType, itemKey);
  const parameters = BLD_ADAPTIVE_MVP.feedback[feedback];
  const hasIssue = feedback !== "normal";
  return {
    ...base,
    familiarity: clamp(
      base.familiarity * (1 - parameters.alpha) +
        parameters.target * parameters.alpha,
      0,
      1,
    ),
    exposureCount: base.exposureCount + 1,
    issueCount: base.issueCount + (hasIssue ? 1 : 0),
    lastSeenAt: updatedAt,
    lastIssueAt: hasIssue ? updatedAt : base.lastIssueAt,
  };
}

const FEEDBACK_PRIORITY: Record<BldKnowledgeFeedback, number> = {
  normal: 0,
  hesitated: 1,
  forgotten: 2,
};

export function applyBldKnowledgeFeedbackBatch(
  currentCards: readonly BldKnowledgeCardV1[],
  inputs: readonly BldKnowledgeFeedbackInput[],
  updatedAt = Date.now(),
): BldKnowledgeCardV1[] {
  const cards = new Map<string, BldKnowledgeCardV1>();
  for (const value of currentCards) {
    const card = normalizeBldKnowledgeCard(value);
    if (card) {
      cards.set(card.id, card);
    }
  }
  const feedbackById = new Map<string, BldKnowledgeFeedbackInput>();
  for (const input of inputs) {
    const id = bldKnowledgeCardId(input.itemType, input.itemKey);
    const existing = feedbackById.get(id);
    if (
      !existing ||
      FEEDBACK_PRIORITY[input.feedback] > FEEDBACK_PRIORITY[existing.feedback]
    ) {
      feedbackById.set(id, input);
    }
  }
  for (const [id, input] of feedbackById) {
    cards.set(id, applyBldKnowledgeFeedback(
      cards.get(id),
      input.itemType,
      input.itemKey,
      input.feedback,
      updatedAt,
    ));
  }
  return [...cards.values()];
}

export function getBldFamiliarity(
  card: BldKnowledgeCardV1 | null | undefined,
): number {
  return normalizeBldKnowledgeCard(card)?.familiarity ?? 0;
}

export function getBldNeedScore(
  card: BldKnowledgeCardV1 | null | undefined,
  recentSolveIndexes: readonly number[] = [],
  now = Date.now(),
): number {
  const normalized = normalizeBldKnowledgeCard(card);
  const familiarity = normalized?.familiarity ?? 0;
  const exposureCount = normalized?.exposureCount ?? 0;
  const newCardBonus = exposureCount < 1
    ? BLD_ADAPTIVE_MVP.newCardBonus.under1Exposure
    : exposureCount < 3
      ? BLD_ADAPTIVE_MVP.newCardBonus.under3Exposures
      : 0;
  const elapsedDays = normalized?.lastSeenAt === null ||
      normalized?.lastSeenAt === undefined
    ? null
    : Math.max(0, now - normalized.lastSeenAt) / 86_400_000;
  const timeBonus = elapsedDays === null
    ? 0
    : elapsedDays >= 30
      ? BLD_ADAPTIVE_MVP.timeBonus.after30Days
      : elapsedDays >= 7
        ? BLD_ADAPTIVE_MVP.timeBonus.after7Days
        : elapsedDays >= 1
          ? BLD_ADAPTIVE_MVP.timeBonus.after1Day
          : 0;
  const recent = new Set(recentSolveIndexes.filter(
    (index) => Number.isInteger(index) &&
      index >= 0 && index < BLD_ADAPTIVE_MVP.recentSolveCount,
  ));
  const repeatPenalty = (recent.has(0)
    ? BLD_ADAPTIVE_MVP.repeatPenalty.previousSolve
    : 0) + [...recent].filter((index) => index > 0).length *
      BLD_ADAPTIVE_MVP.repeatPenalty.eachOtherRecentSolve;
  return clamp(
    1 - familiarity + newCardBonus + timeBonus - repeatPenalty,
    0,
    1.5,
  );
}

function parseBldKnowledgeCardId(cardId: string): {
  itemType: BldKnowledgeItemType;
  itemKey: string;
} | null {
  const separatorIndex = cardId.indexOf(":");
  const itemType = cardId.slice(0, separatorIndex);
  const itemKey = cardId.slice(separatorIndex + 1);
  return (itemType === "formula" || itemType === "mnemonic") && itemKey !== ""
    ? { itemType, itemKey }
    : null;
}

export function settleBldKnowledgeCards(
  currentCards: readonly BldKnowledgeCardV1[],
  trainingCardIds: readonly string[],
  outcome: SolveOutcome,
  issues: readonly BldKnowledgeIssue[],
  updatedAt = Date.now(),
): BldKnowledgeCardV1[] {
  const cards = new Map<string, BldKnowledgeCardV1>();
  for (const value of currentCards) {
    const card = normalizeBldKnowledgeCard(value);
    if (card) {
      cards.set(card.id, card);
    }
  }

  const feedbackById = new Map<string, BldKnowledgeIssue["feedback"]>();
  for (const issue of issues) {
    if (!parseBldKnowledgeCardId(issue.cardId)) {
      continue;
    }
    const existing = feedbackById.get(issue.cardId);
    if (!existing || FEEDBACK_PRIORITY[issue.feedback] > FEEDBACK_PRIORITY[existing]) {
      feedbackById.set(issue.cardId, issue.feedback);
    }
  }

  const cardIds = [...new Set([
    ...trainingCardIds,
    ...feedbackById.keys(),
  ])];
  for (const cardId of cardIds) {
    const identity = parseBldKnowledgeCardId(cardId);
    if (!identity) {
      continue;
    }
    const issue = feedbackById.get(cardId);
    if (outcome === "completed" || issue) {
      cards.set(cardId, applyBldKnowledgeFeedback(
        cards.get(cardId),
        identity.itemType,
        identity.itemKey,
        issue ?? "normal",
        updatedAt,
      ));
      continue;
    }

    const base = cards.get(cardId) ?? createBldKnowledgeCard(
      identity.itemType,
      identity.itemKey,
    );
    cards.set(cardId, {
      ...base,
      exposureCount: base.exposureCount + 1,
      lastSeenAt: updatedAt,
    });
  }
  return [...cards.values()];
}

export function getBldCandidateAverageNeedScore(
  cardIds: readonly string[],
  currentCards: readonly BldKnowledgeCardV1[],
  recentSolveCardIds: readonly (readonly string[])[] = [],
  now = Date.now(),
): number {
  const uniqueCardIds = [...new Set(cardIds)].filter((cardId) =>
    parseBldKnowledgeCardId(cardId) !== null
  );
  if (uniqueCardIds.length === 0) {
    return 0;
  }
  const cards = new Map<string, BldKnowledgeCardV1>();
  for (const value of currentCards) {
    const card = normalizeBldKnowledgeCard(value);
    if (card) {
      cards.set(card.id, card);
    }
  }
  const recent = recentSolveCardIds
    .slice(0, BLD_ADAPTIVE_MVP.recentSolveCount)
    .map((ids) => new Set(ids));
  const total = uniqueCardIds.reduce((sum, cardId) => sum + getBldNeedScore(
    cards.get(cardId),
    recent.flatMap((ids, index) => ids.has(cardId) ? [index] : []),
    now,
  ), 0);
  return total / uniqueCardIds.length;
}
import type { SolveOutcome } from "../types/records";
