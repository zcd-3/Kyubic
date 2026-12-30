import { isDnf } from "../records/solveResult";
import type { SolveRecord } from "../types/records";

export type BestAverage = number | "dnf" | null;

export const historyMetrics = {
  single: { label: "单次", size: 1 },
  ao5: { label: "Ao5", size: 5 },
  ao12: { label: "Ao12", size: 12 },
} as const;

export type HistoryMetric = keyof typeof historyMetrics;

interface HistoryScore {
  value: BestAverage;
  isRecord: boolean;
}

interface HistoryBest {
  value: BestAverage;
  index: number | null;
}

function resultTimeMs(record: SolveRecord): number {
  return record.resultTimeMs ?? record.durationMs;
}

function calculateWindowAverage(
  records: readonly SolveRecord[],
  size: 5 | 12,
  start: number,
): BestAverage {
  if (start + size > records.length) {
    return null;
  }
  const completedTimes = records
    .slice(start, start + size)
    .filter((record) => !isDnf(record))
    .map(resultTimeMs)
    .sort((left, right) => left - right);
  const dnfCount = size - completedTimes.length;

  if (dnfCount >= 2) {
    return "dnf";
  }

  const keptTimes =
    dnfCount === 1
      ? completedTimes.slice(1)
      : completedTimes.slice(1, -1);
  return keptTimes.reduce((total, time) => total + time, 0) /
    keptTimes.length;
}

export function calculateCurrentAverage(
  records: readonly SolveRecord[],
  size: 5 | 12,
): BestAverage {
  return calculateWindowAverage(records, size, 0);
}

export function calculateBestAverage(
  records: readonly SolveRecord[],
  size: 5 | 12,
): BestAverage {
  if (records.length < size) {
    return null;
  }

  let best: number | null = null;
  for (let start = 0; start <= records.length - size; start += 1) {
    const average = calculateWindowAverage(records, size, start);
    if (typeof average === "number" && (best === null || average < best)) {
      best = average;
    }
  }
  return best ?? "dnf";
}

export function calculateHistoryScores(records: readonly SolveRecord[]) {
  const rows: Record<HistoryMetric, HistoryScore>[] = [];
  const best: Record<HistoryMetric, HistoryBest> = {
    single: { value: null, index: null },
    ao5: { value: null, index: null },
    ao12: { value: null, index: null },
  };

  function score(metric: HistoryMetric, index: number): HistoryScore {
    const { size } = historyMetrics[metric];
    const record = records[index];
    const value = size === 1
      ? (isDnf(record) ? "dnf" : resultTimeMs(record))
      : calculateWindowAverage(records, size, index);
    const previous = best[metric].value;
    const isRecord = typeof value === "number" &&
      (typeof previous !== "number" || value < previous);
    if (isRecord) {
      best[metric] = { value, index };
    } else if (size > 1 && previous === null && value === "dnf") {
      best[metric] = { value, index: null };
    }
    return { value, isRecord };
  }

  // Records are newest first. Visit them chronologically so ties keep the first PB.
  for (let index = records.length - 1; index >= 0; index -= 1) {
    rows[index] = {
      single: score("single", index),
      ao5: score("ao5", index),
      ao12: score("ao12", index),
    };
  }
  return { rows, best };
}
