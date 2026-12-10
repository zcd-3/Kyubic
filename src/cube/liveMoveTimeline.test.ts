import { describe, expect, it } from "vitest";
import { TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";
import {
  cubingDurationForMove,
  expandMoveForAnimation,
  LiveMoveTimeline,
  moveProgressToCubingTimestamp,
} from "./liveMoveTimeline";

describe("LiveMoveTimeline", () => {
  it("continues from the current fraction when a move is appended", () => {
    const timeline = new LiveMoveTimeline();
    timeline.appendMove(0);
    expect(timeline.advance(TURN_ANIMATION_DURATION_MS / 2)).toBe(0.5);

    timeline.appendMove(TURN_ANIMATION_DURATION_MS / 2);
    expect(timeline.getProgress()).toBe(0.5);
    expect(timeline.getPendingDurationMs()).toBe(
      TURN_ANIMATION_DURATION_MS * 1.5,
    );

    expect(timeline.advance(TURN_ANIMATION_DURATION_MS)).toBe(1);
    expect(timeline.advance(TURN_ANIMATION_DURATION_MS * 2)).toBe(2);
    expect(timeline.hasPending()).toBe(false);
  });

  it("starts a later move from the previous completed position", () => {
    const timeline = new LiveMoveTimeline();
    timeline.appendMove(0);
    timeline.advance(TURN_ANIMATION_DURATION_MS);
    timeline.appendMove(1000);

    expect(timeline.getProgress()).toBe(1);
    expect(timeline.advance(1000 + TURN_ANIMATION_DURATION_MS)).toBe(2);
  });

  it("supports faster per-move durations without changing logical progress", () => {
    const timeline = new LiveMoveTimeline();
    timeline.appendMove(0, 90);
    timeline.appendMove(0, 45);

    expect(timeline.getPendingDurationMs()).toBe(135);
    expect(timeline.advance(90)).toBe(1);
    expect(timeline.getPendingDurationMs()).toBe(45);
    expect(timeline.advance(135)).toBe(2);
  });

  it("drops stale visual backlog without delaying logical input", () => {
    const timeline = new LiveMoveTimeline();
    timeline.appendMove(0, 90);
    timeline.appendMove(0, 90);
    timeline.appendMove(0, 90);

    timeline.limitPendingDuration(90);

    expect(timeline.getProgress()).toBe(2);
    expect(timeline.getPendingDurationMs()).toBe(90);
    expect(timeline.advance(90)).toBe(3);
  });

  it("maps every input to one visual slot while respecting cubing durations", () => {
    const durations = [
      cubingDurationForMove("U"),
      cubingDurationForMove("R2"),
      cubingDurationForMove("F'"),
    ];
    expect(durations).toEqual([1000, 1500, 1000]);
    expect(moveProgressToCubingTimestamp(0.5, durations)).toBe(500);
    expect(moveProgressToCubingTimestamp(1.5, durations)).toBe(1750);
    expect(moveProgressToCubingTimestamp(3, durations)).toBe(3500);
  });

  it("expands double turns only for animation", () => {
    expect(expandMoveForAnimation("U2")).toEqual(["U", "U"]);
    expect(expandMoveForAnimation("M2")).toEqual(["M", "M"]);
    expect(expandMoveForAnimation("S2")).toEqual(["S", "S"]);
    expect(expandMoveForAnimation("r2")).toEqual(["r", "r"]);
    expect(expandMoveForAnimation("l'")).toEqual(["l'"]);
    expect(expandMoveForAnimation("E2")).toEqual(["E", "E"]);
    expect(expandMoveForAnimation("U'")).toEqual(["U'"]);
  });
});
