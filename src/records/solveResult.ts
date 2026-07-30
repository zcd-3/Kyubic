import type {
  SolveGroup,
  SolveOutcome,
  SolveRecord,
} from "../types/records";

export function getSolveOutcome(record: SolveRecord): SolveOutcome {
  return record.outcome ?? "completed";
}

export function isDnf(record: SolveRecord): boolean {
  return getSolveOutcome(record) === "dnf";
}

export function getSolveGroup(record: SolveRecord): SolveGroup {
  return [1, 2, 3, 4, 5].includes(record.group ?? 1)
    ? (record.group ?? 1)
    : 1;
}
