import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { DOUBLE_TURN_COMBINE_WINDOW_MS } from "../input/moveInputCombiner";
import type { SolveRepository } from "../records/SolveRepository";
import type { SolveRecord } from "../types/records";
import {
  createSolveSessionController,
  FINISH_ANIMATION_DELAY_MS,
  SCRAMBLE_SETTLE_DELAY_MS,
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

function createRecordingPlayer(
  animatedMoves: string[],
): CubingPlayerAdapter {
  return {
    mount() {},
    setSetupAlg() {},
    setAlg() {},
    appendMove(move) {
      animatedMoves.push(move);
    },
    getPendingAnimationDurationMs() {
      return 0;
    },
    setTimestamp() {},
    async getIndexer() {
      return {
        indexToMoveStartTimestamp: () => 0,
        moveDuration: () => 0,
      };
    },
    pause() {},
    resetToSolved() {},
    destroy() {},
  };
}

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
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    expect(controller.getState().status).toBe("inspection");

    controller.handleInput({
      move: "R'",
      receivedAt: 4000,
      source: "debug-button",
    });
    expect(controller.getState().status).toBe("solving");
    await vi.advanceTimersByTimeAsync(
      DOUBLE_TURN_COMBINE_WINDOW_MS,
    );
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

  it("keeps a double turn as one logical move in the saved record", async () => {
    const tracker = await createCubeStateTracker();
    const savedRecords: SolveRecord[] = [];
    const recordingRepository: SolveRepository = {
      async save(record) {
        savedRecords.push(record);
      },
      async getById() {
        return null;
      },
      async list() {
        return [];
      },
    };
    const finishedRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      recordingRepository,
      (record) => finishedRecords.push(record),
    );

    controller.beginScramble("U2");
    controller.handleInput({
      move: "U2",
      receivedAt: 0,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);

    controller.handleInput({
      move: "U",
      receivedAt: 4000,
      source: "debug-button",
    });
    controller.handleInput({
      move: "U",
      receivedAt: 4100,
      source: "debug-button",
    });
    await vi.runAllTimersAsync();

    expect(savedRecords).toHaveLength(1);
    expect(finishedRecords).toHaveLength(1);
    expect(savedRecords[0].solutionAlg).toBe("U2");
    expect(savedRecords[0].moves).toHaveLength(1);
    expect(savedRecords[0].moves[0]).toMatchObject({
      index: 0,
      move: "U2",
    });

    controller.destroy();
  });

  it.each([
    ["M", "R", "L'", "R'", "L", "M'"],
    ["M'", "R'", "L", "R", "L'", "M"],
    ["S", "F", "B'", "F'", "B", "S'"],
    ["S'", "F'", "B", "F", "B'", "S"],
    ["E", "U", "D'", "U'", "D", "E'"],
    ["E'", "U'", "D", "U", "D'", "E"],
  ])(
    "infers Bluetooth %s before cube-state and records its inverse",
    async (
      scramble,
      scrambleFirst,
      scrambleSecond,
      solveFirst,
      solveSecond,
      expectedRecord,
    ) => {
      const tracker = await createCubeStateTracker();
      const savedRecords: SolveRecord[] = [];
      const recordingRepository: SolveRepository = {
        async save(record) {
          savedRecords.push(record);
        },
        async getById() {
          return null;
        },
        async list() {
          return [];
        },
      };
      const controller = createSolveSessionController(
        tracker,
        recordingRepository,
        () => {},
      );
      const animatedMoves: string[] = [];
      controller.setPlayerAdapter(
        createRecordingPlayer(animatedMoves),
      );

      controller.beginScramble(scramble);
      controller.handleInput({
        move: scrambleFirst,
        receivedAt: 1000,
        effectiveAt: 1000,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: scrambleSecond,
        receivedAt: 1020,
        effectiveAt: 1020,
        source: "bluetooth-simulator",
      });
      expect(controller.getState().scrambleIndex).toBe(1);
      await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);

      controller.handleInput({
        move: solveFirst,
        receivedAt: 4000,
        effectiveAt: 4000,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: solveSecond,
        receivedAt: 4020,
        effectiveAt: 4020,
        source: "bluetooth-simulator",
      });
      await vi.runAllTimersAsync();

      expect(savedRecords).toHaveLength(1);
      expect(savedRecords[0].solutionAlg).toBe(expectedRecord);
      expect(savedRecords[0].moves).toHaveLength(1);
      expect(savedRecords[0].moves[0].move).toBe(expectedRecord);
      expect(animatedMoves).toEqual([
        scrambleFirst,
        scrambleSecond,
        solveFirst,
        solveSecond,
      ]);

      controller.destroy();
    },
  );

  it.each(["R", "M", "S", "E"])(
    "canonicalizes three %s turns during correction",
    async (move) => {
      const tracker = await createCubeStateTracker();
      const controller = createSolveSessionController(
        tracker,
        repository,
        () => {},
      );

      controller.beginScramble("U");
      for (let index = 0; index < 3; index += 1) {
        controller.handleInput({
          move,
          receivedAt: index * 100,
          source: "debug-button",
        });
      }

      expect(controller.getState()).toMatchObject({
        status: "correcting",
        deviationMoves: [`${move}'`],
        correctionMoves: [move],
      });

      controller.destroy();
    },
  );

  it("remaps the yellow-center sensor to world U after Bluetooth M2", async () => {
    const tracker = await createCubeStateTracker();
    const savedRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      {
        async save(record) {
          savedRecords.push(record);
        },
        async getById() {
          return null;
        },
        async list() {
          return [];
        },
      },
      () => {},
    );
    const animatedMoves: string[] = [];
    controller.setPlayerAdapter(
      createRecordingPlayer(animatedMoves),
    );
    controller.beginScramble("M2 U");

    for (let turn = 0; turn < 2; turn += 1) {
      const base = 1000 + turn * 40;
      controller.handleInput({
        move: "R",
        receivedAt: base,
        effectiveAt: base,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: "L'",
        receivedAt: base + 20,
        effectiveAt: base + 20,
        source: "bluetooth-simulator",
      });
    }
    expect(controller.getState().scrambleIndex).toBe(1);

    controller.handleInput({
      move: "D",
      receivedAt: 1100,
      effectiveAt: 1100,
      source: "bluetooth-simulator",
    });
    await vi.advanceTimersByTimeAsync(50);

    expect(controller.getState().scrambleIndex).toBe(2);
    expect(controller.getState().status).toBe("scrambling");
    expect(animatedMoves).toEqual([
      "R",
      "L'",
      "R",
      "L'",
      "D",
    ]);

    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    controller.handleInput({
      move: "D'",
      receivedAt: 4000,
      effectiveAt: 4000,
      source: "bluetooth-simulator",
    });
    for (let turn = 0; turn < 2; turn += 1) {
      const base = 4100 + turn * 60;
      controller.handleInput({
        move: "R",
        receivedAt: base,
        effectiveAt: base,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: "L'",
        receivedAt: base + 20,
        effectiveAt: base + 20,
        source: "bluetooth-simulator",
      });
    }
    await vi.runAllTimersAsync();

    expect(savedRecords).toHaveLength(1);
    expect(savedRecords[0].solutionAlg).toBe("U' M2");
    expect(animatedMoves).toEqual([
      "R",
      "L'",
      "R",
      "L'",
      "D",
      "D'",
      "R",
      "L'",
      "R",
      "L'",
    ]);

    controller.destroy();
  });
});
