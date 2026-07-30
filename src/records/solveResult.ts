import type { SolveRecord, SolveOutcome } from "../types/records";

export function getSolveOutcome(record: SolveRecord): SolveOutcome {
  return record.outcome ?? "completed";
}

export function isDnf(record: SolveRecord): boolean {
  return getSolveOutcome(record) === "dnf";
}
