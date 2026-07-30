import { describe, expect, it } from "vitest";
import { createCfopSteps } from "./createCfopSteps";

describe("createCfopSteps completion recovery", () => {
  it("keeps a solved result recordable when CFOP milestones are missing", () => {
    const steps = createCfopSteps(
      [{ index: 0, move: "M'", tMs: 300 }],
      [],
      {
        durationMs: 300,
        pauses: [],
        outcome: "completed",
      },
    );

    expect(steps).toHaveLength(7);
    expect(steps[0]).toMatchObject({
      id: "cross",
      completion: "completed",
      skipped: false,
      moveCount: 1,
    });
    expect(
      steps.slice(1).every(
        (step) =>
          step.completion === "completed" &&
          step.skipped &&
          step.skippedReason === "same-move-completion",
      ),
    ).toBe(true);
  });
});
