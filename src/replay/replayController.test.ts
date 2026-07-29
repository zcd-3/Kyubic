import { describe, expect, it, vi } from "vitest";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import type { CfopStepId, SolveRecord, SolveStep } from "../types/records";
import { createReplayController } from "./replayController";

const ids: CfopStepId[] = [
  "cross",
  "f2l-1",
  "f2l-2",
  "f2l-3",
  "f2l-4",
  "oll",
  "pll",
];

function step(id: CfopStepId, index: number): SolveStep {
  const skipped = id === "f2l-2";
  return {
    id,
    label: id,
    startMoveIndex: skipped ? 0 : index,
    endMoveIndex: skipped ? -1 : index,
    startMs: index * 100,
    endMs: skipped ? index * 100 : (index + 1) * 100,
    durationMs: skipped ? 0 : 100,
    inspectMs: 0,
    executeMs: skipped ? 0 : 100,
    moveCount: skipped ? 0 : 1,
    skipped,
    skippedReason: skipped ? "same-move-completion" : undefined,
  };
}

function record(): SolveRecord {
  return {
    id: "test",
    method: "cfop",
    analysisVersion: 2,
    input: {
      mode: "keyboard",
      source: "keyboard",
      timingSource: "host",
      droppedPacketCount: 0,
    },
    scramble: "R",
    solutionAlg: "R' U",
    inspectionMs: 1000,
    durationMs: 700,
    pauseDurationMs: 0,
    pauseThresholdMs: 600,
    totalInspectMs: 1000,
    totalExecuteMs: 700,
    totalSessionMs: 1700,
    timingEstimateVersion: 1,
    pauses: [],
    moves: [
      { index: 0, move: "R'", tMs: 0 },
      { index: 1, move: "U", tMs: 700 },
    ],
    steps: ids.map(step),
    detectedCfopCrossColor: "white",
    cfopFrameId: "white-cross",
    diagnostics: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function adapter(): CubingPlayerAdapter {
  return {
    mount: vi.fn(),
    setSetupAlg: vi.fn(),
    setAlg: vi.fn(),
    appendMove: vi.fn(),
    getPendingAnimationDurationMs: () => 0,
    setTimestamp: vi.fn(),
    getIndexer: async () => ({
      indexToMoveStartTimestamp: (index) => index * 1000,
      moveDuration: () => 1000,
    }),
    pause: vi.fn(),
    resetToSolved: vi.fn(),
    destroy: vi.fn(),
  };
}

describe("ReplayController CFOP steps", () => {
  it("keeps step highlight synchronized with forward and backward seeks", async () => {
    const controller = await createReplayController(adapter(), record());
    controller.seekToTime(150);
    expect(controller.getState().currentStepIndex).toBe(1);
    controller.seekToTime(50);
    expect(controller.getState().currentStepIndex).toBe(0);
    controller.seekToTime(controller.getState().durationMs);
    expect(controller.getState().currentStepIndex).toBe(-1);
    controller.destroy();
  });

  it("jumps to active stages and ignores skipped stages", async () => {
    const controller = await createReplayController(adapter(), record());
    controller.seekToTime(550);
    controller.seekToStep("f2l-1");
    expect(controller.getState().currentTimeMs).toBe(100);
    controller.seekToStep("f2l-2");
    expect(controller.getState().currentTimeMs).toBe(100);
    expect(controller.getState().playing).toBe(false);
    controller.destroy();
  });
});
