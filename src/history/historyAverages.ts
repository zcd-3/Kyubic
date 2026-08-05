import { isDnf } from "../records/solveResult";
import type { SolveRecord } from "../types/records";

export type BestAverage = number | "dnf" | null;

function resultTimeMs(record: SolveRecord): number {
  return record.resultTimeMs ?? record.durationMs;
}

function calculateWindowAverage(
  records: readonly SolveRecord[],
): number | null {
  const completedTimes = records
    .filter((record) => !isDnf(record))
    .map(resultTimeMs)
    .sort((left, right) => left - right);
  const dnfCount = records.length - completedTimes.length;

  if (dnfCount >= 2) {
    return null;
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
  if (records.length < size) {
    return null;
  }
  return calculateWindowAverage(records.slice(0, size)) ?? "dnf";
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
    const average = calculateWindowAverage(
      records.slice(start, start + size),
    );
    if (average !== null && (best === null || average < best)) {
      best = average;
    }
  }
  return best ?? "dnf";
}
