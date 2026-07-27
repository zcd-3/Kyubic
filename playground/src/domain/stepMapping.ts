import type { ReplayStep } from "./replayTypes";

const NINE_STEP_LABELS = [
  "Cross",
  "F2L 1",
  "F2L 2",
  "F2L 3",
  "F2L 4",
  "OLL 1",
  "OLL 2",
  "PLL 1",
  "PLL 2",
];

const SEVEN_STEP_LABELS = [
  "Cross",
  "F2L 1",
  "F2L 2",
  "F2L 3",
  "F2L 4",
  "OLL",
  "PLL",
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function getStepLabels(count: number): string[] {
  if (count === 9) {
    return [...NINE_STEP_LABELS];
  }

  if (count === 7) {
    return [...SEVEN_STEP_LABELS];
  }

  return Array.from({ length: count }, (_, index) => `Step ${index + 1}`);
}

export function normalizeSteps(value: unknown): ReplayStep[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const labels = getStepLabels(value.length);
  let previousEndMs = 0;

  return value.map((rawStep, index) => {
    const step = asRecord(rawStep);
    const endTimeMs = numberOrZero(step?.cumulative_time);

    if (endTimeMs < previousEndMs) {
      throw new Error("复原阶段累计时间不是单调递增");
    }

    const normalized: ReplayStep = {
      index,
      label: labels[index],
      skipped: step?.skipped === true,
      hasTurns: step?.has_turns === true,
      startTimeMs: previousEndMs,
      endTimeMs,
      totalTimeMs: numberOrZero(step?.time),
      recognitionTimeMs: numberOrZero(step?.recognition_time),
      executionTimeMs: numberOrZero(step?.execution_time),
      turnsPerSecond: numberOrZero(step?.turns_per_second),
      recordedMoves:
        typeof step?.recorded_moves === "string"
          ? step.recorded_moves
          : "",
    };

    previousEndMs = endTimeMs;
    return normalized;
  });
}
