import { describe, expect, it, vi } from "vitest";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import type { CfopStepId, SolveRecord, SolveStep } from "../types/records";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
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

function record(secondMoveTimeMs = 700): SolveRecord {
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
    totalInspectMs: 0,
    totalExecuteMs: 700,
    totalSessionMs: 700,
    timingEstimateVersion: 1,
    pauses: [],
    moves: [
      { index: 0, move: "R'", tMs: 0 },
      { index: 1, move: "U", tMs: secondMoveTimeMs },
    ],
    steps: ids.map(step),
    detectedCfopCrossColor: "white",
    cfopFrameId: "white-cross",
    diagnostics: [],
    completedAt: "2026-01-01T00:00:00.000Z",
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
  it("sets the starting grip before time zero and expresses layer turns in that grip", async () => {
    const solve = record();
    solve.initialRotations = ["y"];
    const player = adapter();
    const controller = await createReplayController(player, solve);

    expect(player.setSetupAlg).toHaveBeenCalledWith("R y");
    expect(player.setAlg).toHaveBeenCalledWith("F' U");
    expect(controller.initialRotations).toEqual(["y"]);
    expect(controller.segments).toHaveLength(2);
    controller.seekToMove(0);
    controller.seekToMove(-1);
    expect(controller.getState().currentTimeMs).toBe(0);
    expect(player.setTimestamp).toHaveBeenLastCalledWith(0);
    controller.destroy();
  });

  it("plays and seeks recorded whole rotations without changing the stage boundaries", async () => {
    const solve = record(400);
    solve.rotations = [
      { move: "y", tMs: 200, beforeMoveIndex: 1 },
      { move: "x2", tMs: 400, beforeMoveIndex: 1 },
    ];
    const player = adapter();
    const controller = await createReplayController(player, solve);

    expect(player.setAlg).toHaveBeenCalledWith("R' y z2 D");
    expect(controller.moves.map((event) => event.tMs)).toEqual([0, 200, 400, 400]);
    controller.seekToMove(2);
    expect(controller.getState()).toMatchObject({ currentMoveIndex: 2, currentTimeMs: 400 });
    expect(player.setTimestamp).toHaveBeenLastCalledWith(3000);
    controller.seekToMove(3);
    expect(controller.getState()).toMatchObject({ currentMoveIndex: 3, currentTimeMs: 400 });
    expect(player.setTimestamp).toHaveBeenLastCalledWith(4000);
    expect(solve.steps.map((entry) => entry.moveCount)).toEqual([1, 1, 0, 1, 1, 1, 1]);
    controller.destroy();
  });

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

  it("seeks dynamic BLD step ids through the shared step API", async () => {
    const bldRecord = record();
    bldRecord.method = "bld";
    bldRecord.steps = [
      {
        ...step("cross", 0),
        id: "bld-1",
        kind: "bld-edge-cycle",
        label: "棱ULRU",
      },
      {
        ...step("f2l-1", 1),
        id: "bld-2",
        kind: "bld-corner-cycle",
        label: "角URBDRF",
      },
    ];
    bldRecord.bld = {
      version: 3,
      settings: structuredClone(DEFAULT_BLD_SETTINGS),
      scrambleFilter: "manual",
      progress: {
        version: 1,
        units: [],
        trustedThroughMoveIndex: 1,
      },
    };
    delete bldRecord.detectedCfopCrossColor;
    delete bldRecord.cfopFrameId;

    const controller = await createReplayController(
      adapter(),
      bldRecord,
    );
    expect(controller.getState().recordedDurationMs).toBe(700);
    expect(controller.getState().durationMs).toBe(700);
    expect(controller.segments[0].realVisualStartMs).toBe(0);
    controller.seekToStep("bld-2");
    expect(controller.getState().currentTimeMs).toBe(100);
    expect(controller.getState().currentStepIndex).toBe(1);
    controller.destroy();
  });

  it("animates next and previous move buttons instead of jumping", async () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        callbacks.push(callback);
        return callbacks.length;
      }),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(0);
    const player = adapter();
    const controller = await createReplayController(player, record(180));
    const nextTarget = controller.segments[0].realEndMs;
    const nextDuration = Math.min(
      Math.max(nextTarget * 0.45, 180),
      480,
    );

    controller.nextMove();
    expect(controller.getState().playing).toBe(true);
    expect(controller.getState().currentTimeMs).toBe(0);

    callbacks.shift()?.(nextDuration / 2);
    expect(controller.getState().currentTimeMs).toBeGreaterThan(0);
    expect(controller.getState().currentTimeMs).toBeLessThan(nextTarget);
    callbacks.shift()?.(nextDuration);
    expect(controller.getState().currentTimeMs).toBe(nextTarget);
    expect(controller.getState().playing).toBe(false);

    const laterBoundary = controller.segments[1].realEndMs;
    controller.seekToTime(laterBoundary);
    const previousTarget = controller.segments[0].realEndMs;
    const previousDistance = laterBoundary - previousTarget;
    const previousDuration = Math.min(
      Math.max(previousDistance * 0.45, 180),
      480,
    );
    nowSpy.mockReturnValue(nextDuration);
    controller.previousMove();
    callbacks.shift()?.(nextDuration + previousDuration / 2);
    expect(controller.getState().currentTimeMs).toBeGreaterThan(
      previousTarget,
    );
    expect(controller.getState().currentTimeMs).toBeLessThan(
      laterBoundary,
    );
    callbacks.shift()?.(nextDuration + previousDuration);
    expect(controller.getState().currentTimeMs).toBe(previousTarget);
    expect(controller.getState().currentMoveIndex).toBe(1);
    expect(controller.getState().playing).toBe(false);

    const returnToStartDuration = Math.min(
      Math.max(previousTarget * 0.45, 180),
      480,
    );
    nowSpy.mockReturnValue(nextDuration + previousDuration);
    controller.previousMove();
    callbacks.shift()?.(
      nextDuration + previousDuration + returnToStartDuration,
    );
    expect(controller.getState().currentTimeMs).toBe(0);
    expect(controller.getState().playing).toBe(false);

    controller.destroy();
    nowSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});
