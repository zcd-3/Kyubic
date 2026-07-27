import { describe, expect, it } from "vitest";
import {
  getStepLabels,
  normalizeSteps,
} from "../domain/stepMapping";

describe("step mapping", () => {
  it("maps nine-stage solves", () => {
    expect(getStepLabels(9)).toEqual([
      "Cross",
      "F2L 1",
      "F2L 2",
      "F2L 3",
      "F2L 4",
      "OLL 1",
      "OLL 2",
      "PLL 1",
      "PLL 2",
    ]);
  });

  it("maps seven-stage solves", () => {
    expect(getStepLabels(7)).toEqual([
      "Cross",
      "F2L 1",
      "F2L 2",
      "F2L 3",
      "F2L 4",
      "OLL",
      "PLL",
    ]);
  });

  it("falls back to numbered labels", () => {
    expect(getStepLabels(3)).toEqual(["Step 1", "Step 2", "Step 3"]);
  });

  it("derives stage boundaries without extending skipped stages", () => {
    const cumulativeTimes = [
      3181, 8364, 11527, 16520, 23279, 26375, 26375, 26375, 26375,
    ];
    const steps = normalizeSteps(
      cumulativeTimes.map((cumulativeTime, index) => ({
        time: index < 6 ? 100 : 0,
        skipped: index >= 6,
        has_turns: index < 6,
        cumulative_time: cumulativeTime,
      })),
    );

    expect(
      steps.map(({ label, startTimeMs, endTimeMs, skipped }) => ({
        label,
        startTimeMs,
        endTimeMs,
        skipped,
      })),
    ).toEqual([
      { label: "Cross", startTimeMs: 0, endTimeMs: 3181, skipped: false },
      {
        label: "F2L 1",
        startTimeMs: 3181,
        endTimeMs: 8364,
        skipped: false,
      },
      {
        label: "F2L 2",
        startTimeMs: 8364,
        endTimeMs: 11527,
        skipped: false,
      },
      {
        label: "F2L 3",
        startTimeMs: 11527,
        endTimeMs: 16520,
        skipped: false,
      },
      {
        label: "F2L 4",
        startTimeMs: 16520,
        endTimeMs: 23279,
        skipped: false,
      },
      {
        label: "OLL 1",
        startTimeMs: 23279,
        endTimeMs: 26375,
        skipped: false,
      },
      {
        label: "OLL 2",
        startTimeMs: 26375,
        endTimeMs: 26375,
        skipped: true,
      },
      {
        label: "PLL 1",
        startTimeMs: 26375,
        endTimeMs: 26375,
        skipped: true,
      },
      {
        label: "PLL 2",
        startTimeMs: 26375,
        endTimeMs: 26375,
        skipped: true,
      },
    ]);
  });
});
