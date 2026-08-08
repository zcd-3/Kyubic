import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { DOUBLE_TURN_COMBINE_WINDOW_MS } from "../input/moveInputCombiner";
import type { SolveRepository } from "../records/SolveRepository";
import type { ScrambleGenerator } from "../scramble/ScrambleGenerator";
import { calculateCorrection } from "../scramble/correctionCalculator";
import type { SolveRecord } from "../types/records";
import { SCRAMBLE_TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";
import type { BldScrambleGenerator } from "../bld/bldTypes";
import {
  createSolveSessionController,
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
  async delete() {},
  async clear() {},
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

  it("starts with persisted method and input mode without connecting Bluetooth", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      undefined,
      {
        initialMethod: "bld",
        initialInputMode: "bluetooth",
      },
    );

    expect(controller.getState()).toMatchObject({
      method: "bld",
      inputMode: "bluetooth",
      connectedDevice: null,
    });

    controller.destroy();
  });

  it("restores the BLD filter before generating the first scramble", async () => {
    const tracker = await createCubeStateTracker();
    const generate = vi.fn<BldScrambleGenerator["generate"]>(
      () => new Promise(() => {}),
    );
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      { generate: async () => "R" },
      {
        initialMethod: "bld",
        initialBldFilter: "corners-solved",
        bldScrambleGenerator: { generate },
      },
    );

    expect(generate).toHaveBeenCalledWith(
      "corners-solved",
      expect.any(Object),
    );

    controller.destroy();
  });

  it("resets an active session when the solve method changes", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
    );

    controller.beginScramble("R U");
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "debug-button",
    });
    controller.handleInput({
      move: "U",
      receivedAt: 100,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    controller.handleInput({
      move: "R'",
      receivedAt: 1000,
      source: "debug-button",
    });
    expect(controller.getState().status).toBe("solving");

    controller.setMethod("bld");

    expect(controller.getState()).toMatchObject({
      method: "bld",
      status: "ready",
      scramble: "",
      scrambleIndex: 0,
      inspectionMs: 0,
      durationMs: 0,
      solveMoves: [],
      bld: null,
    });
    expect(tracker.isSolved()).toBe(true);

    controller.destroy();
  });

  it("returns to ready before the saved record is published", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const finishedRecords: SolveRecord[] = [];
    let resolveSave: (() => void) | undefined;
    const delayedRepository: SolveRepository = {
      async save() {
        await new Promise<void>((resolve) => {
          resolveSave = resolve;
        });
      },
      async getById() {
        return null;
      },
      async list() {
        return [];
      },
      async delete() {},
      async clear() {},
    };
    const controller = createSolveSessionController(
      tracker,
      delayedRepository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved(record) {
          finishedRecords.push(record);
        },
      },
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
    expect(controller.getState().status).toBe("ready");
    expect(createdRecords).toHaveLength(1);
    expect(finishedRecords).toHaveLength(0);

    resolveSave?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(finishedRecords).toHaveLength(1);
    expect(finishedRecords[0].moves[0]).toMatchObject({
      move: "R'",
      tMs: 0,
    });
    expect(finishedRecords[0].inspectionMs).toBeGreaterThan(0);
    expect(finishedRecords[0].steps[0].inspectMs).toBe(0);
    expect(finishedRecords[0].totalSessionMs).toBe(
      finishedRecords[0].durationMs,
    );

    controller.destroy();
  });

  it("pauses move handling while a settings draft is open", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
    );
    controller.beginScramble("R");
    controller.setInputSuspended(true);
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "debug-button",
    });
    expect(controller.getState().scrambleIndex).toBe(0);

    controller.setInputSuspended(false);
    controller.handleInput({
      move: "R",
      receivedAt: 1,
      source: "debug-button",
    });
    expect(controller.getState().scrambleIndex).toBe(1);
    controller.destroy();
  });

  it("saves dynamic BLD steps with observation included in result", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved() {},
      },
    );

    controller.setMethod("bld");
    controller.setRecordGroup(3);
    const solveMoves =
      "R U' R U R U R U' R' U' R2".split(" ");
    const scrambleMoves = calculateCorrection(solveMoves);
    controller.beginScramble(scrambleMoves.join(" "));
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getState().bld?.solveCode).not.toBeNull();

    for (const move of scrambleMoves) {
      controller.handleInput({
        move,
        receivedAt: performance.now(),
        source: "debug-button",
      });
    }
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    await vi.advanceTimersByTimeAsync(1500);
    for (const move of solveMoves) {
      controller.handleInput({
        move,
        receivedAt: performance.now(),
        source: "debug-button",
      });
      await vi.advanceTimersByTimeAsync(50);
    }

    expect(createdRecords).toHaveLength(1);
    expect(createdRecords[0]).toMatchObject({
      method: "bld",
      group: 3,
      inspectionMs: 1500,
      steps: [
        {
          id: "bld-1",
          kind: "bld-edge-cycle",
          completion: "completed",
        },
      ],
      bld: {
        version: 3,
        scrambleFilter: "manual",
        progress: {
          version: 1,
          units: [
            {
              source: "player",
              stepId: "bld-1",
            },
          ],
        },
      },
    });
    expect(createdRecords[0].resultTimeMs).toBe(
      createdRecords[0].inspectionMs + createdRecords[0].durationMs,
    );
    expect(createdRecords[0].bld).not.toHaveProperty("solveCode");
    expect(
      createdRecords[0].bld?.progress.units.flatMap((unit) => [
        ...unit.edgeTargets,
        ...unit.cornerTargets,
      ]),
    ).toEqual(expect.arrayContaining([expect.stringMatching(/^[UDFBRL]{2,3}$/)]));

    controller.destroy();
  });

  it("persists one BLD error tail and inferred DNF code", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved() {},
      },
    );

    controller.setMethod("bld");
    controller.beginScramble("R");
    await Promise.resolve();
    await Promise.resolve();
    controller.handleInput({
      move: "R",
      receivedAt: performance.now(),
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    controller.handleInput({
      move: "U",
      receivedAt: performance.now(),
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(1000);
    controller.markDnf();

    expect(createdRecords).toHaveLength(1);
    expect(createdRecords[0]).toMatchObject({
      method: "bld",
      outcome: "dnf",
      steps: [
        {
          id: "bld-error",
          kind: "bld-error",
          label: "错误",
          completion: "incomplete",
        },
      ],
      bld: {
        version: 3,
        progress: {
          errorStepId: "bld-error",
        },
      },
    });
    expect(
      createdRecords[0].bld?.progress.units.every(
        (unit) => unit.source === "inferred",
      ),
    ).toBe(true);

    controller.destroy();
  });

  it("finishes when the solved state has a whole-cube orientation", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved() {},
      },
    );

    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);

    controller.handleInput({
      move: "L'",
      receivedAt: 4000,
      source: "debug-button",
    });
    controller.handleInput({
      move: "M'",
      receivedAt: 4300,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(
      DOUBLE_TURN_COMBINE_WINDOW_MS,
    );

    expect(controller.getState().status).toBe("ready");
    expect(createdRecords).toHaveLength(1);
    expect(createdRecords[0].solutionAlg).toBe("L' M'");
    expect(createdRecords[0].steps).toHaveLength(7);
    expect(
      createdRecords[0].diagnostics,
    ).not.toContain("cfop-milestones-recovered-at-finish");

    controller.destroy();
  });

  it("marks an active solve DNF and saves its partial replay", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved() {},
      },
      undefined,
      { cfopCrossColors: ["yellow"] },
    );

    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: performance.now(),
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    controller.handleInput({
      move: "U",
      receivedAt: performance.now(),
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(1200);

    controller.markDnf();

    expect(createdRecords).toHaveLength(1);
    expect(createdRecords[0]).toMatchObject({
      outcome: "dnf",
      solutionAlg: "U",
      durationMs: 1200,
      detectedCfopCrossColor: "yellow",
      cfopCandidateCrossColors: ["yellow"],
    });
    expect(createdRecords[0].steps).toHaveLength(7);
    expect(
      createdRecords[0].steps.some(
        (step) => step.completion === "incomplete",
      ),
    ).toBe(true);
    expect(controller.getState().status).toBe("ready");

    controller.destroy();
  });

  it("allows DNF during inspection before the first solve move", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved() {},
      },
    );

    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    await vi.advanceTimersByTimeAsync(800);

    controller.markDnf();

    expect(createdRecords).toHaveLength(1);
    expect(createdRecords[0]).toMatchObject({
      outcome: "dnf",
      solutionAlg: "",
      durationMs: 0,
    });
    expect(createdRecords[0].inspectionMs).toBe(800);
    expect(controller.getState().status).toBe("ready");

    controller.destroy();
  });

  it("keeps an already solved cube as a completed result when DNF is pressed", async () => {
    const tracker = await createCubeStateTracker();
    const createdRecords: SolveRecord[] = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordCreated(record) {
          createdRecords.push(record);
        },
        onRecordSaved() {},
      },
    );

    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 0,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    controller.handleInput({
      move: "R'",
      receivedAt: 1000,
      source: "debug-button",
    });

    controller.markDnf();

    expect(createdRecords).toHaveLength(1);
    expect(createdRecords[0].outcome).toBe("completed");
    expect(controller.getState().status).toBe("ready");

    controller.destroy();
  });

  it("loads random scrambles on startup and reset", async () => {
    const tracker = await createCubeStateTracker();
    const generate = vi
      .fn<ScrambleGenerator["generate"]>()
      .mockResolvedValueOnce("R")
      .mockResolvedValueOnce("U");
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      { generate },
    );

    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getState()).toMatchObject({
      status: "ready",
      scrambleSource: "random",
      scrambleLoadState: "ready",
      scramble: "R",
    });

    controller.reset();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getState()).toMatchObject({
      status: "ready",
      scrambleSource: "random",
      scrambleLoadState: "ready",
      scramble: "U",
    });
    expect(generate).toHaveBeenCalledTimes(2);
    controller.destroy();
  });

  it("initializes runtime once per generated scramble", async () => {
    const tracker = await createCubeStateTracker();
    const resetTracker = vi.spyOn(tracker, "reset");
    let resolveGenerate: ((scramble: string) => void) | undefined;
    const generate = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveGenerate = resolve;
        }),
    );
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      { generate },
    );

    expect(resetTracker).toHaveBeenCalledTimes(1);
    resolveGenerate?.("R");
    await Promise.resolve();
    await Promise.resolve();
    expect(resetTracker).toHaveBeenCalledTimes(1);

    const loadStates: string[] = [];
    const unsubscribe = controller.subscribe((session) => {
      loadStates.push(session.scrambleLoadState);
    });
    loadStates.length = 0;
    resetTracker.mockClear();

    controller.reset();

    expect(resetTracker).toHaveBeenCalledTimes(1);
    expect(loadStates).toEqual(["generating"]);
    resolveGenerate?.("U");
    await Promise.resolve();
    await Promise.resolve();
    expect(resetTracker).toHaveBeenCalledTimes(1);

    unsubscribe();
    controller.destroy();
  });

  it("publishes high-frequency scramble progress before queuing fast animation", async () => {
    const tracker = await createCubeStateTracker();
    const observedIndices: number[] = [];
    const animationDurations: Array<number | undefined> = [];
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
    );
    const player = createRecordingPlayer([]);
    player.appendMove = (_move, durationMs) => {
      observedIndices.push(controller.getState().scrambleIndex);
      animationDurations.push(durationMs);
    };
    controller.setPlayerAdapter(player);
    controller.beginScramble("R U F");

    for (const [index, move] of ["R", "U", "F"].entries()) {
      controller.handleInput({
        move,
        receivedAt: index,
        source: "debug-button",
      });
    }

    expect(controller.getState().scrambleIndex).toBe(3);
    expect(
      controller
        .getState()
        .scrambleTokens.every((token) => token.status === "completed"),
    ).toBe(true);
    expect(observedIndices).toEqual([1, 2, 3]);
    expect(animationDurations).toEqual([
      SCRAMBLE_TURN_ANIMATION_DURATION_MS,
      SCRAMBLE_TURN_ANIMATION_DURATION_MS,
      SCRAMBLE_TURN_ANIMATION_DURATION_MS,
    ]);

    controller.destroy();
  });

  it("does not let a stale random request overwrite manual input", async () => {
    const tracker = await createCubeStateTracker();
    let resolveRandom: ((value: string) => void) | undefined;
    const generator: ScrambleGenerator = {
      generate: () =>
        new Promise((resolve) => {
          resolveRandom = resolve;
        }),
    };
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      generator,
    );

    controller.beginScramble("U", "manual");
    resolveRandom?.("R");
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getState()).toMatchObject({
      scrambleSource: "manual",
      scrambleLoadState: "ready",
      scramble: "U",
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
      async delete() {},
      async clear() {},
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
    ["S", "F'", "B", "F", "B'", "S'"],
    ["S'", "F", "B'", "F'", "B", "S"],
    ["E", "U", "D'", "U'", "D", "E'"],
    ["E'", "U'", "D", "U", "D'", "E"],
  ])(
    "records and animates inferred Bluetooth %s as a slice move",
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
        async delete() {},
        async clear() {},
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
        scramble,
        expectedRecord,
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

  it("remaps CFOP logic and 3D animation after Bluetooth M2", async () => {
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
        async delete() {},
        async clear() {},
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
    expect(controller.getState().status).toBe("ready");
    expect(animatedMoves).toEqual([
      "M",
      "M",
      "U",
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
      "M",
      "M",
      "U",
      "U'",
      "M",
      "M",
    ]);

    controller.destroy();
  });
});
