import { describe, expect, it } from "vitest";
import type { SolveRecord } from "../types/records";
import {
  calculateBestAverage,
  calculateCurrentAverage,
} from "./historyAverages";

function record(
  durationMs: number,
  outcome: "completed" | "dnf" = "completed",
  resultTimeMs?: number,
): SolveRecord {
  return {
    durationMs,
    outcome,
    resultTimeMs,
  } as SolveRecord;
}

describe("history best averages", () => {
  it("returns no value below the requested sample size", () => {
    const records = Array.from({ length: 4 }, () => record(1000));

    expect(calculateCurrentAverage(records, 5)).toBeNull();
    expect(calculateBestAverage(records, 5)).toBeNull();
    expect(calculateCurrentAverage(records, 12)).toBeNull();
    expect(calculateBestAverage(records, 12)).toBeNull();
  });

  it("uses only the latest records for the current average", () => {
    const records = [
      20000,
      21000,
      22000,
      23000,
      24000,
      9000,
      10000,
      11000,
      12000,
      13000,
    ].map((time) => record(time));

    expect(calculateCurrentAverage(records, 5)).toBe(22000);
    expect(calculateBestAverage(records, 5)).toBe(11000);
  });

  it("finds the best consecutive ao5 window and trims both extremes", () => {
    const records = [
      9000,
      10000,
      11000,
      12000,
      13000,
      30000,
    ].map((time) => record(time));

    expect(calculateBestAverage(records, 5)).toBe(11000);
  });

  it("uses the displayed BLD result time when it is present", () => {
    const records = Array.from(
      { length: 5 },
      (_, index) => record(1000, "completed", 10000 + index * 1000),
    );

    expect(calculateBestAverage(records, 5)).toBe(12000);
  });

  it("drops one DNF as the worst result", () => {
    const records = [
      record(9000),
      record(10000),
      record(11000),
      record(12000),
      record(0, "dnf"),
    ];

    expect(calculateBestAverage(records, 5)).toBe(11000);
  });

  it("reports DNF when every ao5 window contains at least two DNFs", () => {
    const records = [
      record(9000),
      record(10000),
      record(11000),
      record(0, "dnf"),
      record(0, "dnf"),
    ];

    expect(calculateCurrentAverage(records, 5)).toBe("dnf");
    expect(calculateBestAverage(records, 5)).toBe("dnf");
  });

  it("calculates ao12 after removing the fastest and slowest result", () => {
    const records = Array.from(
      { length: 12 },
      (_, index) => record((index + 1) * 1000),
    );

    expect(calculateBestAverage(records, 12)).toBe(6500);
  });
});
