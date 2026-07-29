import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import { SLICE_MOVE_COMBINE_WINDOW_MS } from "../input/moveInputCombiner";
import { NoopSolveRepository } from "../records/NoopSolveRepository";
import { createSolveSessionController } from "./solveSessionController";

describe("solve input modes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("requires a synchronized smart cube before Bluetooth scrambling", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      new NoopSolveRepository(),
      () => undefined,
    );
    controller.setInputMode("bluetooth");
    controller.beginScramble("R");

    expect(controller.getState()).toMatchObject({
      status: "ready",
      scramble: "",
      bluetoothConnectionState: expect.any(String),
    });
    expect(controller.getState().errorMessage).toMatch(/连接/);
    controller.destroy();
  });

  it("accepts only Bluetooth events while Bluetooth mode is active", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      new NoopSolveRepository(),
      () => undefined,
    );
    controller.setInputMode("bluetooth");
    controller.setBluetoothConnection("connected", {
      protocol: "moyu-ai-v10",
      displayName: "WCU_MY32",
    });
    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "keyboard",
    });
    expect(controller.getState().scrambleIndex).toBe(0);

    controller.handleInput({
      move: "R",
      receivedAt: 1,
      source: "bluetooth",
      sequence: 1,
    });
    await vi.advanceTimersByTimeAsync(SLICE_MOVE_COMBINE_WINDOW_MS);
    expect(controller.getState().scrambleIndex).toBe(1);
    controller.destroy();
  });

  it("stops accepting events after an input stream is invalidated", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      new NoopSolveRepository(),
      () => undefined,
    );
    controller.beginScramble("R");
    controller.invalidateInputStream("test gap", 2);
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "keyboard",
    });

    expect(controller.getState()).toMatchObject({
      scrambleIndex: 0,
      inputStreamValid: false,
      droppedPacketCount: 2,
    });
    controller.destroy();
  });
});
