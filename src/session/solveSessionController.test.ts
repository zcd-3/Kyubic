import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import type { SolveRepository } from "../records/SolveRepository";
import type { SolveRecord } from "../types/records";
import {
  createSolveSessionController,
  FINISH_ANIMATION_DELAY_MS,
} from "./solveSessionController";

const repository: SolveRepository = {
  async save() {},
  async getById() {
    return null;
  },
  async list() {
    return [];
  },
};

describe("solveSessionController finish transition", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for the final live animation before opening replay", async () => {
    const tracker = await createCubeStateTracker();
    const finishedRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      (record) => finishedRecords.push(record),
    );

    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(3260);
    expect(controller.getState().status).toBe("inspection");

    controller.handleInput({
      move: "R'",
      receivedAt: 4000,
      source: "debug-button",
    });
    expect(controller.getState().status).toBe("finished");
    expect(finishedRecords).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(
      FINISH_ANIMATION_DELAY_MS - 1,
    );
    expect(finishedRecords).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(finishedRecords).toHaveLength(1);
    expect(finishedRecords[0].moves[0]).toMatchObject({
      move: "R'",
      tMs: 0,
    });

    controller.destroy();
  });
});
