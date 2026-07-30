import { describe, expect, it } from "vitest";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import type { TimedMove } from "../types/moves";
import { createCfopSteps } from "./createCfopSteps";
import { WHITE_CROSS_FRAME, YELLOW_CROSS_FRAME } from "./cfopFrame";
import { CfopProgressTracker } from "./cfopProgressTracker";
import { createCfopAnalyzer } from "./cfopAnalyzer";
import { inspectCfopState } from "./cfopStateInspector";

describe("CFOP progress", () => {
  it("tracks only the configured CFOP cross colors", async () => {
    const tracker = await createCubeStateTracker();
    tracker.applyMove("R");
    const analyzer = createCfopAnalyzer(["yellow"]);
    analyzer.initialize(tracker.cloneState());

    expect(analyzer.finish().color).toBe("yellow");
    expect(() => createCfopAnalyzer([])).toThrow(
      "CFOP 至少需要一种底色",
    );
  });

  it("recognizes both supported cross colors on a solved cube", async () => {
    const tracker = await createCubeStateTracker();

    expect(inspectCfopState(tracker.cloneState(), WHITE_CROSS_FRAME)).toEqual(
      expect.objectContaining({
        crossComplete: true,
        solvedF2LSlots: expect.arrayContaining([
          "front-right",
          "front-left",
          "back-left",
          "back-right",
        ]),
        ollComplete: true,
        solved: true,
      }),
    );
    expect(inspectCfopState(tracker.cloneState(), YELLOW_CROSS_FRAME)).toEqual(
      expect.objectContaining({
        crossComplete: true,
        solvedF2LSlots: expect.arrayContaining([
          "front-right",
          "front-left",
          "back-left",
          "back-right",
        ]),
        ollComplete: true,
        solved: true,
      }),
    );
  });

  it("captures later stages on one move and marks them skipped", async () => {
    const tracker = await createCubeStateTracker();
    tracker.applyMove("R");
    const progress = new CfopProgressTracker(WHITE_CROSS_FRAME);
    expect(progress.initialize(tracker.cloneState())).toHaveLength(0);

    tracker.applyMove("R'");
    const move: TimedMove = {
      index: 0,
      move: "R'",
      tMs: 700,
      source: "keyboard",
    };
    progress.update(tracker.cloneState(), move);
    const milestones = progress.getMilestones();
    expect(milestones).toHaveLength(7);
    expect(milestones.every((item) => item.completedAtMoveIndex === 0)).toBe(
      true,
    );

    const steps = createCfopSteps([move], milestones, {
      durationMs: 700,
      pauses: [],
    });
    expect(steps[0]).toMatchObject({
      id: "cross",
      skipped: false,
      moveCount: 1,
      inspectMs: 0,
      executeMs: 700,
    });
    expect(
      steps.reduce(
        (total, step) =>
          total + step.inspectMs + step.executeMs,
        0,
      ),
    ).toBe(700);
    expect(steps.slice(1).every((step) => step.skipped)).toBe(true);
    expect(
      steps.slice(1).every(
        (step) => step.skippedReason === "same-move-completion",
      ),
    ).toBe(true);
  });

  it("marks stages completed by the initial scramble as skipped", async () => {
    const tracker = await createCubeStateTracker();
    const progress = new CfopProgressTracker(WHITE_CROSS_FRAME);
    const milestones = progress.initialize(tracker.cloneState());
    const steps = createCfopSteps([], milestones, {
      durationMs: 0,
      pauses: [],
    });

    expect(steps).toHaveLength(7);
    expect(steps.every((step) => step.skipped)).toBe(true);
    expect(
      steps.every(
        (step) => step.skippedReason === "initial-state-complete",
      ),
    ).toBe(true);
  });

  it("keeps seven stages for a DNF with an incomplete current stage", () => {
    const move: TimedMove = {
      index: 0,
      move: "U",
      tMs: 0,
      source: "keyboard",
    };
    const steps = createCfopSteps([move], [], {
      durationMs: 1200,
      pauses: [],
      outcome: "dnf",
    });

    expect(steps).toHaveLength(7);
    expect(steps[0]).toMatchObject({
      id: "cross",
      completion: "incomplete",
      durationMs: 1200,
      moveCount: 1,
      skipped: false,
    });
    expect(
      steps.slice(1).every(
        (step) =>
          step.completion === "not-reached" &&
          step.skippedReason === "dnf-not-reached",
      ),
    ).toBe(true);
  });
});
