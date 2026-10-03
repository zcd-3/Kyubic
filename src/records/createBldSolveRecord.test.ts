import { describe, expect, it } from "vitest";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { createInitialSession } from "../session/SolveSession";
import type { BldProgressAnalysisResult } from "../bld/bldProgressTypes";
import { isBldSolveRecord } from "../types/records";
import {
  createBldSolveRecord,
  createBldKnowledgeFeedback,
} from "./createBldSolveRecord";
import { LocalSolveRepository } from "./LocalSolveRepository";
import { BldLibraryRepository } from "../bld/BldLibraryRepository";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { vi } from "vitest";

describe("createBldSolveRecord", () => {
  it("uses the CFOP table timing fields with Inspect as step pause time", async () => {
    const session = createInitialSession("ready");
    session.method = "bld";
    session.scramble = "R";
    session.durationMs = 1100;
    session.solveMoves = [
      { index: 0, move: "R", tMs: 0 },
      { index: 1, move: "U", tMs: 100 },
      { index: 2, move: "R'", tMs: 1000 },
      { index: 3, move: "U'", tMs: 1100 },
    ];
    const bldSettings = structuredClone(DEFAULT_BLD_SETTINGS);
    bldSettings.letters.edges.UL = "V";
    session.bld = {
      settings: bldSettings,
      solveCode: {
        version: 2,
        scheme: "chichu",
        edgeTargets: ["UL", "RU"],
        cornerTargets: ["URB", "BUR"],
        edges: ["C", "H"],
        corners: ["G", "H"],
        display: { edges: "CH", corners: "GH" },
      },
      scrambleFilter: "manual",
      trainingCards: [{
        id: "mnemonic:CH",
        itemType: "mnemonic",
        itemKey: "CH",
        displayCode: "CH",
        hasMaterial: true,
      }],
      trainingMaterial: {
        filledFormulaKeys: [
          "edge|UF|UL|RU",
          "corner|UFR|URB|DRF",
        ],
        filledMnemonicCodes: ["VH", "GX", "CH"],
      },
    };
    const analysis: BldProgressAnalysisResult = {
      detectedSteps: [
        {
          id: "bld-1",
          kind: "bld-edge-cycle",
          label: "棱VH",
          edgeTargets: ["V", "H"],
          cornerTargets: [],
          startMoveIndex: 0,
          endMoveIndex: 1,
          startMs: 0,
          endMs: 100,
        },
        {
          id: "bld-2",
          kind: "bld-corner-cycle",
          label: "角GX",
          edgeTargets: [],
          cornerTargets: ["G", "X"],
          startMoveIndex: 2,
          endMoveIndex: 3,
          startMs: 100,
          endMs: 1100,
        },
      ],
      progress: {
        version: 1,
        units: [
          {
            id: "player-1",
            kind: "edge-cycle",
            label: "棱VH",
            edgeTargets: ["V", "H"],
            cornerTargets: [],
            source: "player",
            stepId: "bld-1",
          },
          {
            id: "player-2",
            kind: "corner-cycle",
            label: "角GX",
            edgeTargets: [],
            cornerTargets: ["G", "X"],
            source: "player",
            stepId: "bld-2",
          },
        ],
        mnemonicUnits: [
          {
            id: "mnemonic-1",
            kind: "edge-cycle",
            label: "棱VH",
            edgeTargets: ["V", "H"],
            cornerTargets: [],
            source: "player",
          },
          {
            id: "mnemonic-2",
            kind: "corner-cycle",
            label: "角GX",
            edgeTargets: [],
            cornerTargets: ["G", "X"],
            source: "player",
          },
        ],
        trustedThroughMoveIndex: 3,
      },
      diagnostics: [],
    };

    const record = createBldSolveRecord(
      session,
      analysis,
      "completed",
    );

    expect(record.steps).toMatchObject([
      {
        label: "棱ULRU",
        durationMs: 100,
        inspectMs: 0,
        executeMs: 100,
      },
      {
        label: "角URBDRF",
        durationMs: 1000,
        inspectMs: 720,
        executeMs: 280,
      },
    ]);
    expect(record.totalInspectMs).toBe(720);
    expect(record.totalExecuteMs).toBe(380);
    expect(
      record.steps.reduce((total, step) => total + step.durationMs, 0),
    ).toBe(record.durationMs);
    expect(
      record.steps.every(
        (step) =>
          step.executeMs === step.durationMs - step.inspectMs,
      ),
    ).toBe(true);
    expect(record.bld).not.toHaveProperty("solveCode");
    expect(record.bld?.trainingCards?.map((card) => card.id)).toEqual([
      "mnemonic:VH",
      "mnemonic:GX",
      "formula:edge|UF|UL|RU",
      "formula:corner|UFR|URB|DRF",
    ]);
    expect(record.bld?.trainingCards).not.toContainEqual(
      expect.objectContaining({ id: "mnemonic:CH" }),
    );
    expect(record.bld?.progress.units).toMatchObject([
      { edgeTargets: ["UL", "RU"] },
      { cornerTargets: ["URB", "DRF"] },
    ]);
    expect(record.bld?.progress.mnemonicUnits).toMatchObject([
      { edgeTargets: ["UL", "RU"] },
      { cornerTargets: ["URB", "DRF"] },
    ]);

    if (!isBldSolveRecord(record)) {
      throw new Error("expected BLD record");
    }
    const saved = createBldKnowledgeFeedback({
      record,
      currentCards: [],
      issues: [{ cardId: "mnemonic:VH", feedback: "hesitated" }],
      settledAt: 50,
    });
    expect(saved.cards[0]).toMatchObject({
      id: "mnemonic:VH",
      exposureCount: 1,
      issueCount: 1,
      lastSeenAt: 50,
    });
    expect(saved.record.bld.knowledgeFeedback).toEqual({
      settledAt: 50,
      issues: [{ cardId: "mnemonic:VH", feedback: "hesitated" }],
    });
    expect(createBldKnowledgeFeedback({
      record: saved.record,
      currentCards: saved.cards,
      issues: [],
    })).toEqual(saved);

    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(factory, "atomic-feedback");
    const library = new BldLibraryRepository(factory, "atomic-feedback");
    await repository.save(record);
    const put = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "solve-records") throw new Error("save failed");
      return put.apply(this, args);
    });
    await expect(repository.saveBldKnowledgeFeedback(record.id, [], 50)).rejects.toThrow("save failed");
    spy.mockRestore();
    expect(await library.listKnowledgeCards()).toEqual([]);
    expect((await repository.getById(record.id))?.bld?.knowledgeFeedback).toBeUndefined();
    const otherWindow = new LocalSolveRepository(factory, "atomic-feedback");
    const [first, second] = await Promise.all([
      repository.saveBldKnowledgeFeedback(record.id, [{ cardId: "mnemonic:VH", feedback: "hesitated" }], 50),
      otherWindow.saveBldKnowledgeFeedback(record.id, [], 100),
    ]);
    expect(second.record).toEqual(first.record);
    expect(second.cards).toEqual(expect.arrayContaining(first.cards));
    expect((await library.listKnowledgeCards()).every((card) => card.exposureCount === 1)).toBe(true);
  });
});
