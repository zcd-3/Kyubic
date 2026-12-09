import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { DOUBLE_TURN_COMBINE_WINDOW_MS } from "../input/moveInputCombiner";
import { createHistoryGroupData, parseHistoryGroupData } from "../history/historyGroupData";
import type { SolveRepository } from "../records/SolveRepository";
import { reanalyzeAndSaveBldSolveRecord } from "../records/createBldSolveRecord";
import { isValidSolveRecord } from "../records/validateSolveRecord";
import type { ScrambleGenerator } from "../scramble/ScrambleGenerator";
import { calculateCorrection } from "../scramble/correctionCalculator";
import {
  isBldSolveRecord,
  type SolveRecord,
} from "../types/records";
import { SCRAMBLE_TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";
import type { BldScrambleGenerator } from "../bld/bldTypes";
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_BLD_SETTINGS,
} from "../settings/appSettings";
import { BldReplayCode } from "../replay/BldReplayCode";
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

const REPORTED_MISSING_CORNER_STEPS_SCRAMBLE =
  "U F U F L F' D2 R' U' L2 B U' F2 U R2 U L2 D2 L2 U";
const REPORTED_MISSING_CORNER_STEPS_SOLUTION =
  "R L' R' F R S R' F' R S' L R' S R' F R S' R' F' R R2 D L2 L' R B M' B2 L' R D M' L2 U' R2 L R' L B' L' S L B L' S' L' R L2 M' M' D' M D2 M' D' M' L R' L2 L2 F B R' F' R B' R' F R F' L' L' L' F D2 R' F' R B2 R' F R B2 D' D' F' L L' F2 B' R' F R B R' F' R F F L F' B R' F R B' R' F' R F R B R' U' R B R' B' R' U R2 B' R' B'";

function algMoves(alg: string): string[] {
  return alg.split(/\s+/).filter(Boolean);
}

const ROUX_SCRAMBLE = "L' R B R' L R U2 R' U' R U' R U L2 U";
const ROUX_SOLUTION = "U' L2 U' R2 R U R' U R U2 R' M U' M'";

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

  it("keeps the generated BLD training-card snapshot on the active session", async () => {
    const tracker = await createCubeStateTracker();
    const trainingCards = [{
      id: "mnemonic:AB",
      itemType: "mnemonic" as const,
      itemKey: "AB",
      displayCode: "AB",
      hasMaterial: true,
    }];
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      { generate: async () => "R" },
      {
        initialMethod: "bld",
        bldScrambleGenerator: {
          async generate() {
            return {
              scramble: "R",
              filter: "none",
              code: {
                version: 2,
                scheme: "chichu",
                edgeTargets: ["UR", "UB"],
                cornerTargets: [],
                edges: ["A", "B"],
                corners: [],
                display: { edges: "AB", corners: "已复原" },
              },
              attemptCount: 1,
              trainingCards,
            };
          },
        },
      },
    );

    await Promise.resolve();
    await Promise.resolve();
    const applied = controller.getState().bld?.trainingCards;
    expect(applied).toEqual(trainingCards);
    controller.setBldRecommendation(null);
    trainingCards[0].displayCode = "changed";
    expect(controller.getState().bld?.trainingCards[0].displayCode).toBe("AB");
    controller.destroy();
  });

  it("starts the next BLD scramble before later feedback can affect following requests", async () => {
    const tracker = await createCubeStateTracker();
    const firstRecommendation = {
      formulaEnabled: true,
      mnemonicEnabled: true,
      formulaWeight: 50,
      mnemonicWeight: 50,
      knowledgeCards: [],
      filledFormulaKeys: [],
      filledMnemonicCodes: [],
      recentSolveCardIds: [],
      scoredAt: 1,
    };
    const nextRecommendation = {
      ...firstRecommendation,
      knowledgeCards: [{
        version: 1 as const,
        id: "mnemonic:AB",
        itemType: "mnemonic" as const,
        itemKey: "AB",
        familiarity: 0.05,
        exposureCount: 1,
        issueCount: 0,
        lastSeenAt: 2,
        lastIssueAt: null,
      }],
      scoredAt: 2,
    };
    const generate = vi.fn<BldScrambleGenerator["generate"]>(async () => ({
      scramble: "R",
      filter: "none",
      code: {
        version: 2,
        scheme: "chichu",
        edgeTargets: ["UR", "UB"],
        cornerTargets: [],
        edges: ["A", "B"],
        corners: [],
        display: { edges: "AB", corners: "已复原" },
      },
      attemptCount: 1,
      trainingCards: [],
    }));
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      { generate: async () => "R" },
      {
        initialMethod: "bld",
        initialBldRecommendation: firstRecommendation,
        bldScrambleGenerator: { generate },
      },
    );

    await Promise.resolve();
    await Promise.resolve();
    controller.handleInput({
      move: "R",
      receivedAt: performance.now(),
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    controller.handleInput({
      move: "R'",
      receivedAt: performance.now(),
      source: "debug-button",
    });
    await vi.runAllTimersAsync();

    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][2]?.recommendation).toEqual(
      firstRecommendation,
    );
    controller.setBldRecommendation(nextRecommendation);
    controller.reset();
    expect(generate).toHaveBeenCalledTimes(3);
    expect(generate.mock.calls[2][2]?.recommendation).toEqual(
      nextRecommendation,
    );
    controller.destroy();
  });

  it("parses and freezes training cards when a manual BLD scramble is applied", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      undefined,
      {
        initialMethod: "bld",
        initialBldRecommendation: {
          formulaEnabled: false,
          mnemonicEnabled: false,
          formulaWeight: 50,
          mnemonicWeight: 50,
          knowledgeCards: [],
          filledFormulaKeys: [],
          filledMnemonicCodes: [],
          recentSolveCardIds: [],
          scoredAt: 1,
        },
      },
    );

    controller.beginScramble(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE);
    await Promise.resolve();
    await Promise.resolve();
    const applied = controller.getState().bld?.trainingCards ?? [];
    expect(applied.length).toBeGreaterThan(0);
    controller.setBldRecommendation(null);
    expect(controller.getState().bld?.trainingCards).toEqual(applied);
    controller.destroy();
  });

  it("restores both BLD filters before generating the first scramble", async () => {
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
        initialBldMnemonicPractice: { edges: ["G"], corners: ["A"] },
        initialBldCodeLengthLimit: 13,
        bldScrambleGenerator: { generate },
      },
    );

    expect(generate).toHaveBeenCalledWith(
      "corners-solved",
      expect.any(Object),
      { codeLengthLimit: 13, recommendation: null, mnemonicPractice: { edges: ["G"], corners: ["A"] } },
    );

    controller.reset();
    expect(generate).toHaveBeenLastCalledWith("corners-solved", expect.any(Object),
      expect.objectContaining({ mnemonicPractice: { edges: ["G"], corners: ["A"] } }));
    controller.setBldMnemonicPractice(undefined);
    controller.reset();
    expect(generate).toHaveBeenLastCalledWith("corners-solved", expect.any(Object),
      { codeLengthLimit: 13, recommendation: null });

    controller.destroy();
  });

  it("falls back to an unlimited BLD code length and persists the reset", async () => {
    const tracker = await createCubeStateTracker();
    const pending = new Promise<never>(() => {});
    const generate = vi.fn<BldScrambleGenerator["generate"]>()
      .mockRejectedValueOnce(new Error("length limit exhausted"))
      .mockReturnValueOnce(pending);
    const onBldCodeLengthLimitReset = vi.fn();
    const controller = createSolveSessionController(
      tracker,
      repository,
      {
        onRecordSaved() {},
        onBldCodeLengthLimitReset,
      },
      { generate: async () => "R" },
      {
        initialMethod: "bld",
        initialBldCodeLengthLimit: 1,
        bldScrambleGenerator: { generate },
      },
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate).toHaveBeenLastCalledWith(
      "none",
      expect.any(Object),
      { codeLengthLimit: 13, recommendation: null },
    );
    expect(controller.getState().bldCodeLengthLimit).toBe(13);
    expect(onBldCodeLengthLimitReset).toHaveBeenCalledOnce();
    controller.destroy();
  });

  it("does not retry an unlimited BLD generation failure", async () => {
    const tracker = await createCubeStateTracker();
    const generate = vi.fn<BldScrambleGenerator["generate"]>()
      .mockRejectedValue(new Error("worker failed"));
    const onBldCodeLengthLimitReset = vi.fn();
    const controller = createSolveSessionController(
      tracker,
      repository,
      { onRecordSaved() {}, onBldCodeLengthLimitReset },
      { generate: async () => "R" },
      {
        initialMethod: "bld",
        initialBldCodeLengthLimit: 13,
        bldScrambleGenerator: { generate },
      },
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(generate).toHaveBeenCalledOnce();
    expect(onBldCodeLengthLimitReset).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({
      bldCodeLengthLimit: 13,
      scrambleLoadState: "error",
      errorMessage: "worker failed",
    });
    controller.destroy();
  });

  it("does not relax length or mnemonic constraints when specialty generation fails", async () => {
    const tracker = await createCubeStateTracker();
    const generate = vi.fn<BldScrambleGenerator["generate"]>()
      .mockRejectedValue(new Error("incompatible filters"));
    const onBldCodeLengthLimitReset = vi.fn();
    const mnemonicPractice = { edges: ["G"], corners: ["A"] };
    const controller = createSolveSessionController(
      tracker, repository, { onRecordSaved() {}, onBldCodeLengthLimitReset },
      { generate: async () => "R" },
      {
        initialMethod: "bld",
        initialBldCodeLengthLimit: 1,
        initialBldMnemonicPractice: mnemonicPractice,
        bldScrambleGenerator: { generate },
      },
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(generate).toHaveBeenCalledOnce();
    expect(onBldCodeLengthLimitReset).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({
      bldCodeLengthLimit: 1,
      bldMnemonicPractice: mnemonicPractice,
      scrambleLoadState: "error",
      errorMessage: "incompatible filters",
    });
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

  it.each(["cfop", "roux", "bld"] as const)(
    "records the key-to-key duration and move timestamps independently for %s",
    async (method) => {
      const tracker = await createCubeStateTracker();
      const onRecordCreated = vi.fn<(record: SolveRecord) => void>();
      const controller = createSolveSessionController(
        tracker,
        repository,
        { onRecordCreated, onRecordSaved() {} },
        undefined,
        { initialMethod: method, manualTimerEnabled: true },
      );
      controller.beginScramble("R");
      await Promise.resolve();
      await Promise.resolve();

      const scrambleCompletedAt = performance.now();
      controller.handleInput({ move: "R", receivedAt: scrambleCompletedAt, source: "keyboard" });
      expect(controller.getState()).toMatchObject({
        status: "inspection",
        inspectionStartedAt: scrambleCompletedAt,
      });

      await vi.advanceTimersByTimeAsync(900);
      controller.startManualTimer();
      expect(controller.getState()).toMatchObject({
        status: "solving",
        inspectionMs: 900,
        solveMoves: [],
      });
      await vi.advanceTimersByTimeAsync(300);
      controller.handleInput({ move: "R'", receivedAt: performance.now(), source: "keyboard" });
      await vi.advanceTimersByTimeAsync(DOUBLE_TURN_COMBINE_WINDOW_MS + 20);
      expect(tracker.isSolved()).toBe(true);
      expect(controller.getState().status).toBe("solving");
      expect(onRecordCreated).not.toHaveBeenCalled();

      controller.stopManualTimer();
      controller.stopManualTimer();
      expect(onRecordCreated).toHaveBeenCalledTimes(1);
      const record = onRecordCreated.mock.calls[0][0];
      expect(record).toMatchObject({
        method,
        outcome: "completed",
        inspectionMs: 900,
        durationMs: 500,
        resultTimeMs: method === "bld" ? 1400 : 500,
        moves: [{ move: "R'", tMs: 300 }],
      });
      expect(isValidSolveRecord(record)).toBe(true);
      controller.destroy();
    },
  );

  it("corrects an early turn without restarting observation and records an unsolved stop as DNF", async () => {
    const tracker = await createCubeStateTracker();
    const onRecordCreated = vi.fn<(record: SolveRecord) => void>();
    const controller = createSolveSessionController(
      tracker, repository, { onRecordCreated, onRecordSaved() {} },
    );
    controller.setManualTimerEnabled(true);
    controller.beginScramble("R");
    const turn = (move: string) => controller.handleInput({
      move, receivedAt: performance.now(), source: "keyboard",
    });
    turn("R");
    const { inspectionStartedAt } = controller.getState();
    await vi.advanceTimersByTimeAsync(250);
    turn("R'");
    controller.startManualTimer();
    expect(controller.getState()).toMatchObject({
      status: "correcting",
      correctionMoves: ["R"],
      solveMoves: [],
    });
    turn("R");
    expect(controller.getState()).toMatchObject({
      status: "inspection", inspectionStartedAt, scrambleIndex: 1,
    });
    controller.startManualTimer();
    await vi.advanceTimersByTimeAsync(1000);
    controller.stopManualTimer();
    expect(onRecordCreated).toHaveBeenCalledWith(expect.objectContaining({
      outcome: "dnf", inspectionMs: 250, durationMs: 1000, moves: [],
    }));
    controller.destroy();
  });

  it("includes a buffered Bluetooth turn when the manual timer is stopped", async () => {
    const tracker = await createCubeStateTracker();
    const onRecordCreated = vi.fn<(record: SolveRecord) => void>();
    const controller = createSolveSessionController(
      tracker, repository, { onRecordCreated, onRecordSaved() {} }, undefined,
      { initialInputMode: "bluetooth", manualTimerEnabled: true },
    );
    controller.beginScramble("R");
    controller.handleInput({ move: "R", receivedAt: performance.now(), source: "bluetooth" });
    controller.startManualTimer();
    await vi.advanceTimersByTimeAsync(250);
    const receivedAt = performance.now();
    controller.handleInput({
      move: "R'", receivedAt, effectiveAt: receivedAt + 70, source: "bluetooth",
    });
    expect(tracker.isSolved()).toBe(false);
    controller.stopManualTimer();
    expect(onRecordCreated).toHaveBeenCalledWith(expect.objectContaining({
      outcome: "completed", durationMs: 250, moves: [expect.objectContaining({ tMs: 250 })],
    }));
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

  it("persists and renders every unit from the reported edge solve", async () => {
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
      { initialMethod: "bld" },
    );

    controller.beginScramble(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE);
    await Promise.resolve();
    await Promise.resolve();
    for (const move of algMoves(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE)) {
      controller.handleInput({
        move,
        receivedAt: performance.now(),
        source: "debug-button",
      });
      await vi.advanceTimersByTimeAsync(
        DOUBLE_TURN_COMBINE_WINDOW_MS + 1,
      );
    }
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    for (const move of algMoves(REPORTED_MISSING_CORNER_STEPS_SOLUTION)) {
      controller.handleInput({
        move,
        receivedAt: performance.now(),
        source: "debug-button",
      });
      await vi.advanceTimersByTimeAsync(
        DOUBLE_TURN_COMBINE_WINDOW_MS + 1,
      );
    }
    await vi.runAllTimersAsync();

    expect(createdRecords).toHaveLength(1);
    const record = createdRecords[0];
    expect(isBldSolveRecord(record)).toBe(true);
    if (!isBldSolveRecord(record)) {
      throw new Error("expected a BLD record");
    }
    record.bld.trainingCards = [{
      id: "mnemonic:RS",
      itemType: "mnemonic",
      itemKey: "RS",
      displayCode: "RS",
      hasMaterial: false,
    }];
    record.bld.knowledgeFeedback = {
      settledAt: 10,
      issues: [{ cardId: "mnemonic:RS", feedback: "hesitated" }],
    };
    expect(isValidSolveRecord(record)).toBe(true);
    expect(record.solutionAlg).toBe(REPORTED_MISSING_CORNER_STEPS_SOLUTION);
    expect(record.bld.progress.units.every((unit) => unit.source === "player"))
      .toBe(true);

    const staleRecord = structuredClone(record);
    staleRecord.bld.progress.units = staleRecord.bld.progress.units.slice(0, 5);
    staleRecord.steps = staleRecord.steps.slice(0, 5);
    staleRecord.moves = staleRecord.moves.slice(
      0,
      staleRecord.steps.at(-1)!.endMoveIndex + 1,
    );
    expect(staleRecord.solutionAlg).toBe(
      REPORTED_MISSING_CORNER_STEPS_SOLUTION,
    );
    expect(staleRecord.moves.length).toBeLessThan(
      algMoves(staleRecord.solutionAlg).length,
    );
    let persistedRecord: SolveRecord | null = null;
    const refreshedRecord = await reanalyzeAndSaveBldSolveRecord(
      staleRecord,
      {
        ...repository,
        async save(savedRecord) {
          persistedRecord = savedRecord;
        },
      },
    );
    expect(refreshedRecord.bld.progress.units.map((unit) => unit.source))
      .toEqual(Array(10).fill("player"));
    expect(refreshedRecord.moves.map((move) => move.move)).toEqual(
      algMoves(REPORTED_MISSING_CORNER_STEPS_SOLUTION),
    );
    expect(refreshedRecord.bld.trainingCards?.map((card) => card.id))
      .toContain("mnemonic:RS");
    expect(refreshedRecord.bld.trainingCards?.some(
      (card) => card.itemType === "formula",
    )).toBe(true);
    expect(refreshedRecord.bld.knowledgeFeedback).toEqual(
      record.bld.knowledgeFeedback,
    );
    expect(isValidSolveRecord(refreshedRecord)).toBe(true);
    expect(persistedRecord).toEqual(refreshedRecord);

    const html = renderToStaticMarkup(
      createElement(BldReplayCode, {
        record: refreshedRecord,
        settings: structuredClone(DEFAULT_BLD_SETTINGS),
        hoverSettings: DEFAULT_APP_SETTINGS.display.bldCodeHover,
      }),
    );
    for (const label of [
      "棱RS",
      "棱CH",
      "棱NP",
      "棱XY",
      "棱KG",
      "角FG",
      "角XO",
      "角SN",
      "角YG",
      "奇偶",
    ]) {
      expect(html).toContain(label);
    }
    expect(html.match(/class="bld-code-unit is-player"/g)).toHaveLength(10);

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

  it.each([
    { outcome: "completed", inputMode: "keyboard" },
    { outcome: "completed", inputMode: "bluetooth" },
    { outcome: "dnf", inputMode: "keyboard" },
  ] as const)("saves and exports a $outcome Roux replay through $inputMode", async ({
    outcome,
    inputMode,
  }) => {
    const tracker = await createCubeStateTracker();
    const save = vi.fn(repository.save);
    const controller = createSolveSessionController(tracker, { ...repository, save }, () => {});
    controller.setMethod("roux");
    controller.setInputMode(inputMode);
    controller.beginScramble(ROUX_SCRAMBLE);
    const source = inputMode === "bluetooth" ? "bluetooth-simulator" : "keyboard";
    const input = (move: string) => {
      controller.handleInput({ move, receivedAt: performance.now(), source });
    };

    algMoves(ROUX_SCRAMBLE).forEach(input);
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
    const solution = algMoves(ROUX_SOLUTION);
    const recordedMoves = outcome === "completed" ? solution : solution.slice(0, 11);
    // The physical B center moves to logical U after M.
    const inputs = inputMode === "bluetooth"
      ? [...recordedMoves.slice(0, -3).map((move) => [move]), ["R", "L'"], ["B'"], ["R'", "L"]]
      : recordedMoves.map((move) => [move]);
    for (const [index, moves] of inputs.entries()) {
      moves.forEach(input);
      const beforeCombinedTurn = outcome === "dnf" && index === inputs.length - 1;
      await vi.advanceTimersByTimeAsync(beforeCombinedTurn ? 50 : 300);
    }
    if (outcome === "dnf") {
      // The first R' finishes CMLL, but the second rolls it into one R2.
      input("R'");
      controller.markDnf();
    }

    expect(save).toHaveBeenCalledTimes(1);
    const record = save.mock.calls[0][0];
    expect(record).toMatchObject({
      method: "roux",
      outcome,
      rouxColors: { bottom: "yellow", firstBlockSide: "orange" },
    });
    expect(record.steps.map((step) => step.label)).toEqual([
      "First Block", "Second Block", "CMLL", "LSE",
    ]);
    expect(record.steps.map((step) => step.endMoveIndex)).toEqual(
      outcome === "completed" ? [0, 3, 10, 13] : [0, 3, 10, 10],
    );
    expect(record.steps.map((step) => step.completion)).toEqual(
      outcome === "completed"
        ? ["completed", "completed", "completed", "completed"]
        : ["completed", "completed", "incomplete", "not-reached"],
    );
    if (outcome === "dnf") {
      expect(record.moves.at(-1)?.move).toBe("R2");
    } else {
      expect(record.solutionAlg).toBe(ROUX_SOLUTION);
    }
    expect(record.steps.reduce((sum, step) => sum + step.moveCount, 0)).toBe(record.moves.length);
    expect(record.totalSessionMs).toBe(record.durationMs);
    expect(parseHistoryGroupData(createHistoryGroupData(1, [record]), 1)).toEqual([record]);
    expect(controller.getState()).toMatchObject({ method: "roux", status: "ready" });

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

  it("restores the default CFOP view through scramble generation", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
      { generate: async () => "R" },
    );
    const resetView = vi.fn();
    const player = createRecordingPlayer([]);
    player.resetView = resetView;
    controller.setPlayerAdapter(player);

    controller.reset();

    expect(resetView).toHaveBeenCalledOnce();
    await Promise.resolve();
    await Promise.resolve();
    expect(resetView).toHaveBeenCalledTimes(2);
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
      inferredMove,
      firstInput,
      secondInput,
      inverseFirstInput,
      inverseSecondInput,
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

      controller.beginScramble("R");
      controller.handleInput({
        move: "R",
        receivedAt: 1000,
        effectiveAt: 1000,
        source: "debug-button",
      });
      expect(controller.getState().scrambleIndex).toBe(1);
      await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);

      controller.handleInput({
        move: firstInput,
        receivedAt: 4000,
        effectiveAt: 4000,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: secondInput,
        receivedAt: 4020,
        effectiveAt: 4020,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: inverseFirstInput,
        receivedAt: 4100,
        effectiveAt: 4100,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: inverseSecondInput,
        receivedAt: 4120,
        effectiveAt: 4120,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: "R'",
        receivedAt: 4200,
        effectiveAt: 4200,
        source: "debug-button",
      });
      await vi.runAllTimersAsync();

      expect(savedRecords).toHaveLength(1);
      expect(savedRecords[0].solutionAlg).toBe(
        `${inferredMove} ${expectedRecord} R'`,
      );
      expect(savedRecords[0].moves).toHaveLength(3);
      expect(savedRecords[0].moves.slice(0, 2).map(({ move }) => move)).toEqual([
        inferredMove,
        expectedRecord,
      ]);
      expect(animatedMoves).toEqual([
        "R",
        inferredMove,
        expectedRecord,
        "R'",
      ]);

      controller.destroy();
    },
  );

  it.each([
    ["M", "R", "L'"],
    ["M'", "R'", "L"],
    ["S", "F'", "B"],
    ["S'", "F", "B'"],
    ["E", "U", "D'"],
    ["E'", "U'", "D"],
  ])(
    "does not infer Bluetooth %s while scrambling",
    async (_sliceMove, firstInput, secondInput) => {
      const tracker = await createCubeStateTracker();
      const controller = createSolveSessionController(
        tracker,
        repository,
        () => {},
      );
      const animatedMoves: string[] = [];
      controller.setPlayerAdapter(createRecordingPlayer(animatedMoves));
      controller.beginScramble(`${firstInput} ${secondInput} U`);

      controller.handleInput({
        move: firstInput,
        receivedAt: 1000,
        effectiveAt: 1000,
        source: "bluetooth-simulator",
      });
      controller.handleInput({
        move: secondInput,
        receivedAt: 1020,
        effectiveAt: 1020,
        source: "bluetooth-simulator",
      });

      expect(controller.getState()).toMatchObject({
        status: "ready",
        scrambleIndex: 2,
        correctionMoves: [],
      });
      expect(animatedMoves).toEqual([firstInput, secondInput]);
      controller.destroy();
    },
  );

  it("canonicalizes three outer-layer turns during correction", async () => {
    const move = "R";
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
  });

  it.each(["M", "S", "E"])(
    "rejects direct %s input while scrambling",
    async (move) => {
      const tracker = await createCubeStateTracker();
      const controller = createSolveSessionController(
        tracker,
        repository,
        () => {},
      );
      const animatedMoves: string[] = [];
      controller.setPlayerAdapter(createRecordingPlayer(animatedMoves));
      controller.beginScramble("U");

      controller.handleInput({
        move,
        receivedAt: 0,
        source: "debug-button",
      });

      expect(controller.getState()).toMatchObject({
        status: "ready",
        scrambleIndex: 0,
        errorMessage: `打乱阶段不支持中层转动：${move}`,
      });
      expect(animatedMoves).toEqual([]);
      controller.destroy();
    },
  );

  it.each(["debug-button", "bluetooth-simulator"] as const)(
    "completes the current scramble token from equivalent %s correction input",
    async (source) => {
      const tracker = await createCubeStateTracker();
      const controller = createSolveSessionController(
        tracker,
        repository,
        () => {},
      );

      controller.beginScramble("D R");
      controller.handleInput({ move: "D'", receivedAt: 0, source });
      await vi.advanceTimersByTimeAsync(50);
      expect(controller.getState()).toMatchObject({
        status: "correcting",
        correctionMoves: ["D"],
      });

      controller.handleInput({ move: "D'", receivedAt: 100, source });
      await vi.advanceTimersByTimeAsync(50);
      expect(controller.getState()).toMatchObject({
        status: "correcting",
        correctionMoves: ["D2"],
      });

      controller.handleInput({ move: "D'", receivedAt: 200, source });
      await vi.advanceTimersByTimeAsync(50);
      expect(controller.getState()).toMatchObject({
        status: "ready",
        scrambleIndex: 1,
        deviationMoves: [],
        correctionMoves: [],
        scrambleTokens: [
          { notation: "D", status: "completed" },
          { notation: "R", status: "remaining" },
        ],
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
    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 1000,
      effectiveAt: 1000,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);

    for (let turn = 0; turn < 2; turn += 1) {
      const base = 4000 + turn * 40;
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

    controller.handleInput({
      move: "D'",
      receivedAt: 4100,
      effectiveAt: 4100,
      source: "bluetooth-simulator",
    });
    controller.handleInput({
      move: "D",
      receivedAt: 4150,
      effectiveAt: 4150,
      source: "bluetooth-simulator",
    });
    for (let turn = 0; turn < 2; turn += 1) {
      const base = 4200 + turn * 60;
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
    controller.handleInput({
      move: "R'",
      receivedAt: 4400,
      effectiveAt: 4400,
      source: "debug-button",
    });
    await vi.runAllTimersAsync();

    expect(savedRecords).toHaveLength(1);
    expect(savedRecords[0].solutionAlg).toBe("M2 U' U M2 R'");
    expect(animatedMoves).toEqual([
      "R",
      "M",
      "M",
      "U'",
      "U",
      "M",
      "M",
      "R'",
    ]);

    controller.destroy();
  });

  it("resets the CFOP face coordinates for the next solve", async () => {
    const tracker = await createCubeStateTracker();
    const controller = createSolveSessionController(
      tracker,
      repository,
      () => {},
    );
    const animatedMoves: string[] = [];
    controller.setPlayerAdapter(createRecordingPlayer(animatedMoves));
    controller.beginScramble("F");
    controller.handleInput({
      move: "F",
      receivedAt: 900,
      source: "debug-button",
    });
    await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);

    controller.handleInput({
      move: "F",
      receivedAt: 1000,
      source: "bluetooth-simulator",
    });
    controller.handleInput({
      move: "B'",
      receivedAt: 1020,
      source: "bluetooth-simulator",
    });

    controller.reset();
    controller.beginScramble("R");
    controller.handleInput({
      move: "R",
      receivedAt: 2000,
      source: "bluetooth-simulator",
    });
    await vi.advanceTimersByTimeAsync(50);

    expect(animatedMoves.at(-1)).toBe("R");
    controller.destroy();
  });
});
