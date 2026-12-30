import { describe, expect, it } from "vitest";
import type { SolveRecord } from "../types/records";
import {
  calculateBestAverage,
  calculateCurrentAverage,
  calculateHistoryScores,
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

describe("per-solve history scores (newest first)", () => {
  it("ends both rolling averages at the displayed solve, including the first full window", () => {
    const records = Array.from({ length: 13 }, (_, i) => record((13 - i) * 1000));
    const { rows, best } = calculateHistoryScores(records);
    expect(rows[0].ao5.value).toBe(11000);
    expect(rows[0].ao12.value).toBe(7500);
    expect(rows[1].ao12).toEqual({ value: 6500, isRecord: true });
    expect(rows[2].ao12).toEqual({ value: null, isRecord: false });
    expect(rows[8].ao5).toEqual({ value: 3000, isRecord: true });
    expect(rows[9].ao5.value).toBeNull();
    expect(best).toEqual({
      single: { value: 1000, index: 12 },
      ao5: { value: 3000, index: 8 },
      ao12: { value: 6500, index: 1 },
    });
  });

  it("keeps historical improvements and jumps to the first occurrence of each best", () => {
    const records = [
      record(20000),
      ...Array.from({ length: 13 }, () => record(9000)),
      ...Array.from({ length: 12 }, () => record(11000)),
    ];
    const { rows, best } = calculateHistoryScores(records);
    expect(rows[13].single.isRecord).toBe(true);
    expect(rows[12].single.isRecord).toBe(false);
    expect(rows[14].ao12.isRecord).toBe(true);
    expect(rows[1].ao12.isRecord).toBe(false);
    expect(rows[0].ao5.isRecord).toBe(false);
    expect(best.single).toEqual({ value: 9000, index: 13 });
    expect(best.ao5).toEqual({ value: 9000, index: 10 });
    expect(best.ao12).toEqual({ value: 9000, index: 3 });
  });

  it("ignores DNF singles, counts one DNF as worst and uses BLD result time", () => {
    const records = [
      record(1000, "completed", 14000),
      record(10000), record(11000), record(12000),
      record(0, "dnf"), record(0, "dnf"),
    ];
    const { rows, best } = calculateHistoryScores(records);
    expect(rows[5].single).toEqual({ value: "dnf", isRecord: false });
    expect(rows[1].ao5).toEqual({ value: "dnf", isRecord: false });
    expect(rows[0].single).toEqual({ value: 14000, isRecord: false });
    expect(rows[0].ao5).toEqual({ value: 37000 / 3, isRecord: true });
    expect(best.single.index).toBe(1);
    expect(best.ao5.index).toBe(0);
    expect(best.ao12.index).toBeNull();
  });

  it("provides no jump targets for missing or all-DNF results", () => {
    expect(calculateHistoryScores([]).rows).toEqual([]);
    const { best } = calculateHistoryScores(Array.from({ length: 12 }, () => record(0, "dnf")));
    expect(best).toEqual({
      single: { value: null, index: null },
      ao5: { value: "dnf", index: null },
      ao12: { value: "dnf", index: null },
    });
  });
});
