import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import type { SolveRecord } from "../types/records";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { LocalSolveRepository } from "./LocalSolveRepository";

function record(
  id: string,
  completedAt: string,
  durationMs = 1000,
): SolveRecord {
  return {
    id,
    method: "cfop",
    analysisVersion: 2,
    input: {
      mode: "keyboard",
      source: "keyboard",
      timingSource: "host",
      droppedPacketCount: 0,
    },
    scramble: "R",
    solutionAlg: "R'",
    inspectionMs: 0,
    durationMs,
    pauseDurationMs: 0,
    pauseThresholdMs: 600,
    totalInspectMs: 0,
    totalExecuteMs: durationMs,
    totalSessionMs: durationMs,
    timingEstimateVersion: 1,
    pauses: [],
    moves: [{ index: 0, move: "R'", tMs: durationMs }],
    steps: [],
    detectedCfopCrossColor: "white",
    cfopFrameId: "white-cross",
    diagnostics: [],
    completedAt,
  };
}

describe("LocalSolveRepository", () => {
  it("updates only the AI analysis on an existing record", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "ai-analysis-records",
    );
    const original = record("ai", "2026-07-29T01:00:00.000Z");
    await repository.save(original);

    const updated = await repository.saveAiAnalysis("ai", {
      version: 1,
      summary: "Cross 规划清晰。",
      generatedAt: "2026-07-29T02:00:00.000Z",
      provider: "deepseek",
      model: "deepseek-v4-flash",
      comparisonKind: "cross",
      playerCandidate: {
        id: "player",
        kind: "cross",
        crossColor: "white",
        setupAlg: "x2 R",
        solutionAlg: "R'",
        moveCount: 1,
      },
      recommendedCandidate: {
        id: "recommended",
        kind: "cross",
        crossColor: "white",
        setupAlg: "x2 R",
        solutionAlg: "R'",
        moveCount: 1,
      },
    });

    expect(updated).toEqual({
      ...original,
      aiAnalysis: {
        version: 1,
        summary: "Cross 规划清晰。",
        generatedAt: "2026-07-29T02:00:00.000Z",
        provider: "deepseek",
        model: "deepseek-v4-flash",
        comparisonKind: "cross",
        playerCandidate: {
          id: "player",
          kind: "cross",
          crossColor: "white",
          setupAlg: "x2 R",
          solutionAlg: "R'",
          moveCount: 1,
        },
        recommendedCandidate: {
          id: "recommended",
          kind: "cross",
          crossColor: "white",
          setupAlg: "x2 R",
          solutionAlg: "R'",
          moveCount: 1,
        },
      },
    });
    expect(await repository.getById("ai")).toEqual(updated);
  });

  it("does not create a partial record for a missing AI target", async () => {
    const repository = new LocalSolveRepository(
      new IDBFactory(),
      "missing-ai-record",
    );

    await expect(
      repository.saveAiAnalysis("missing", {
        version: 1,
        summary: "不会保存",
        generatedAt: "2026-07-29T02:00:00.000Z",
      }),
    ).rejects.toThrow("找不到需要更新的历史记录");
    expect(await repository.list()).toEqual([]);
  });

  it("persists full records and restores them from a new instance", async () => {
    const factory = new IDBFactory();
    const databaseName = "restore-records";
    const first = new LocalSolveRepository(factory, databaseName);
    const expected = record("one", "2026-07-29T01:00:00.000Z");

    await first.save(expected);

    const second = new LocalSolveRepository(factory, databaseName);
    expect(await second.getById("one")).toEqual(expected);
  });

  it("persists Phase 6 BLD steps and reconstruction code", async () => {
    const factory = new IDBFactory();
    const databaseName = "bld-progress-records";
    const repository = new LocalSolveRepository(factory, databaseName);
    const expected: SolveRecord = {
      ...record("bld", "2026-07-30T01:00:00.000Z"),
      method: "bld",
      resultTimeMs: 1800,
      steps: [
        {
          id: "bld-1",
          kind: "bld-edge-cycle",
          label: "棱CH",
          startMoveIndex: 0,
          endMoveIndex: 0,
          startMs: 0,
          endMs: 1000,
          durationMs: 1000,
          inspectMs: 0,
          executeMs: 1000,
          moveCount: 1,
          skipped: false,
          completion: "completed",
        },
      ],
      bld: {
        version: 2,
        settings: structuredClone(DEFAULT_BLD_SETTINGS),
        solveCode: {
          version: 1,
          scheme: "chichu",
          corners: [],
          edges: ["C", "H"],
          display: { corners: "已复原", edges: "CH" },
        },
        scrambleFilter: "manual",
        progress: {
          version: 1,
          trustedThroughMoveIndex: 0,
          units: [
            {
              id: "player-1",
              kind: "edge-cycle",
              label: "棱CH",
              edgeTargets: ["C", "H"],
              cornerTargets: [],
              source: "player",
              stepId: "bld-1",
            },
          ],
        },
      },
    };
    delete expected.detectedCfopCrossColor;
    delete expected.cfopFrameId;

    await repository.save(expected);

    const restored = await new LocalSolveRepository(
      factory,
      databaseName,
    ).getById("bld");
    expect(restored).toEqual(expected);
  });

  it("lists newest records first", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(factory, "sort-records");
    await repository.save(record("older", "2026-07-28T01:00:00.000Z"));
    await repository.save(record("newer", "2026-07-29T01:00:00.000Z"));

    expect((await repository.list()).map((item) => item.id)).toEqual([
      "newer",
      "older",
    ]);
  });

  it("overwrites the same id instead of duplicating it", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(factory, "retry-records");
    await repository.save(
      record("same", "2026-07-29T01:00:00.000Z", 1000),
    );
    await repository.save(
      record("same", "2026-07-29T01:00:00.000Z", 800),
    );

    const records = await repository.list();
    expect(records).toHaveLength(1);
    expect(records[0].durationMs).toBe(800);
  });

  it("separates legacy observation time from first-stage inspect", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "timing-migration-records",
    );
    const legacy = record(
      "legacy",
      "2026-07-29T01:00:00.000Z",
      1000,
    );
    legacy.inspectionMs = 3000;
    legacy.totalInspectMs = 3000;
    legacy.totalSessionMs = 4000;
    legacy.steps = [
      {
        id: "cross",
        label: "Cross",
        startMoveIndex: 0,
        endMoveIndex: 0,
        startMs: 0,
        endMs: 1000,
        durationMs: 1000,
        inspectMs: 3000,
        executeMs: 1000,
        moveCount: 1,
        skipped: false,
      },
    ];

    await repository.save(legacy);

    expect(await repository.getById("legacy")).toMatchObject({
      inspectionMs: 3000,
      durationMs: 1000,
      totalInspectMs: 0,
      totalExecuteMs: 1000,
      totalSessionMs: 1000,
      steps: [{ inspectMs: 0, executeMs: 1000 }],
    });
  });

  it("deletes one record without affecting the others", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "delete-records",
    );
    await repository.save(
      record("keep", "2026-07-29T01:00:00.000Z"),
    );
    await repository.save(
      record("remove", "2026-07-29T02:00:00.000Z"),
    );

    await repository.delete("remove");

    expect((await repository.list()).map((item) => item.id)).toEqual([
      "keep",
    ]);
  });

  it("clears every persisted record", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "clear-records",
    );
    await repository.save(
      record("one", "2026-07-29T01:00:00.000Z"),
    );
    await repository.save(
      record("two", "2026-07-29T02:00:00.000Z"),
    );

    await repository.clear();

    expect(await repository.list()).toEqual([]);
  });
});
