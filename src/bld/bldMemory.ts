import {
  createEmptyCard,
  fsrs,
  Rating,
  State,
  type Card,
  type Grade,
} from "ts-fsrs";

export type BldReviewItemType = "formula" | "mnemonic";
export type BldReviewRating = "again" | "hard" | "good" | "easy";

export interface BldFsrsParameters {
  requestRetention: number;
  maximumIntervalDays: number;
}

export interface BldReviewCardV1 {
  version: 1;
  id: string;
  itemType: BldReviewItemType;
  itemKey: string;
  dueAt: string;
  lastReviewedAt: string | null;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: State;
}

export interface BldReviewResult {
  card: BldReviewCardV1;
  baseCard: BldReviewCardV1 | null;
}

export type BldReviewHandler = (
  itemType: BldReviewItemType,
  itemKey: string,
  rating: BldReviewRating,
  baseCard: BldReviewCardV1 | null | undefined,
  reviewedAt: Date,
) => Promise<BldReviewResult>;

const scheduler = fsrs();

const RATINGS: Record<BldReviewRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export function bldReviewCardId(
  itemType: BldReviewItemType,
  itemKey: string,
): string {
  return `${itemType}:${itemKey}`;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isValidDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function normalizeBldReviewCard(
  value: unknown,
): BldReviewCardV1 | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<BldReviewCardV1>;
  if (
    candidate.version !== 1 ||
    (candidate.itemType !== "formula" && candidate.itemType !== "mnemonic") ||
    typeof candidate.itemKey !== "string" ||
    candidate.itemKey === "" ||
    candidate.id !== bldReviewCardId(candidate.itemType, candidate.itemKey) ||
    !isValidDate(candidate.dueAt) ||
    (candidate.lastReviewedAt !== null &&
      !isValidDate(candidate.lastReviewedAt)) ||
    !isFiniteNonNegative(candidate.stability) ||
    !isFiniteNonNegative(candidate.difficulty) ||
    !isFiniteNonNegative(candidate.elapsedDays) ||
    !isFiniteNonNegative(candidate.scheduledDays) ||
    !Number.isInteger(candidate.learningSteps) ||
    Number(candidate.learningSteps) < 0 ||
    !Number.isInteger(candidate.reps) ||
    Number(candidate.reps) < 0 ||
    !Number.isInteger(candidate.lapses) ||
    Number(candidate.lapses) < 0 ||
    !Number.isInteger(candidate.state) ||
    Number(candidate.state) < State.New ||
    Number(candidate.state) > State.Relearning
  ) {
    return null;
  }
  return structuredClone(candidate as BldReviewCardV1);
}

function toFsrsCard(card: BldReviewCardV1): Card {
  return {
    due: new Date(card.dueAt),
    last_review: card.lastReviewedAt
      ? new Date(card.lastReviewedAt)
      : undefined,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsedDays,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
  };
}

function fromFsrsCard(
  itemType: BldReviewItemType,
  itemKey: string,
  card: Card,
): BldReviewCardV1 {
  return {
    version: 1,
    id: bldReviewCardId(itemType, itemKey),
    itemType,
    itemKey,
    dueAt: card.due.toISOString(),
    lastReviewedAt: card.last_review?.toISOString() ?? null,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
  };
}

export function reviewBldCard(
  current: BldReviewCardV1 | null,
  itemType: BldReviewItemType,
  itemKey: string,
  rating: BldReviewRating,
  parameters: BldFsrsParameters,
  now = new Date(),
): BldReviewCardV1 {
  const card = current
    ? toFsrsCard(current)
    : createEmptyCard(now);
  return fromFsrsCard(
    itemType,
    itemKey,
    fsrs({
      request_retention: parameters.requestRetention,
      maximum_interval: parameters.maximumIntervalDays,
    }).next(card, now, RATINGS[rating]).card,
  );
}

export function getBldFamiliarity(
  card: BldReviewCardV1 | null | undefined,
  now = new Date(),
): number {
  if (!card || card.reps === 0) {
    return 0;
  }
  const retrievability = scheduler.get_retrievability(
    toFsrsCard(card),
    now,
    false,
  );
  const stabilityMastery = 1 - Math.exp(-card.stability / 7);
  return Math.round(
    Math.max(0, Math.min(1, retrievability * stabilityMastery)) * 100,
  );
}
