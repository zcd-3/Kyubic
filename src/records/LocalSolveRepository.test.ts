import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import type { SolveRecord } from "../types/records";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { LocalSolveRepository } from "./LocalSolveRepository";
import { BldLibraryRepository } from "../bld/BldLibraryRepository";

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
  it("keeps V1 solve records when the BLD stores upgrade the database", async () => {
    const factory = new IDBFactory();
    const databaseName = "upgrade-to-bld-libraries";
    const openRequest = factory.open(databaseName, 1);
    openRequest.addEventListener("upgradeneeded", () => {
      openRequest.result.createObjectStore("solve-records", {
        keyPath: "id",
      });
    });
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      openRequest.addEventListener("success", () => resolve(openRequest.result));
      openRequest.addEventListener("error", () => reject(openRequest.error));
    });
    const transaction = database.transaction("solve-records", "readwrite");
    transaction.objectStore("solve-records").put(
      record("keep", "2026-08-08T01:00:00.000Z"),
    );
    await new Promise<void>((resolve, reject) => {
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("error", () => reject(transaction.error));
    });
    database.close();

    await new BldLibraryRepository(factory, databaseName).listFormulas();
    expect(
      await new LocalSolveRepository(factory, databaseName).getById("keep"),
    ).toMatchObject({ id: "keep" });
  });

  it("drops legacy AI analysis when loading a record", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "legacy-ai-records",
    );
    await repository.save({
      ...record("legacy-ai", "2026-07-29T01:00:00.000Z"),
      aiAnalysis: {
        summary: "旧分析",
      },
    } as SolveRecord);

    expect(await repository.getById("legacy-ai")).not.toHaveProperty(
      "aiAnalysis",
    );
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
          label: "棱ULRU",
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
        version: 3,
        settings: structuredClone(DEFAULT_BLD_SETTINGS),
        scrambleFilter: "manual",
        progress: {
          version: 1,
          trustedThroughMoveIndex: 0,
          units: [
            {
              id: "player-1",
              kind: "edge-cycle",
              label: "棱ULRU",
              edgeTargets: ["UL", "RU"],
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

  it("replaces one group without changing records in other groups", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "replace-group-records",
    );
    await repository.save({
      ...record("keep", "2026-07-29T01:00:00.000Z"),
      group: 1,
    });
    await repository.save({
      ...record("old", "2026-07-29T02:00:00.000Z"),
      group: 2,
    });

    await repository.replaceGroup(2, [
      record("new", "2026-07-29T03:00:00.000Z"),
    ]);

    expect(await repository.list()).toMatchObject([
      { id: "new", group: 2 },
      { id: "keep", group: 1 },
    ]);
  });

  it("rejects an imported id collision without deleting the target group", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "replace-group-collision",
    );
    await repository.save({
      ...record("shared", "2026-07-29T01:00:00.000Z"),
      group: 1,
    });
    await repository.save({
      ...record("old", "2026-07-29T02:00:00.000Z"),
      group: 2,
    });

    await expect(
      repository.replaceGroup(2, [
        record("shared", "2026-07-29T03:00:00.000Z"),
      ]),
    ).rejects.toThrow("与其他组冲突");
    expect((await repository.list()).map((item) => item.id)).toEqual([
      "old",
      "shared",
    ]);
  });

  it("atomically replaces all five groups", async () => {
    const factory = new IDBFactory();
    const repository = new LocalSolveRepository(
      factory,
      "replace-all-records",
    );
    await repository.save({
      ...record("old", "2026-07-29T01:00:00.000Z"),
      group: 1,
    });

    await repository.replaceAll([
      { ...record("group-2", "2026-07-29T02:00:00.000Z"), group: 2 },
      { ...record("group-5", "2026-07-29T05:00:00.000Z"), group: 5 },
    ]);

    expect(await repository.list()).toMatchObject([
      { id: "group-5", group: 5 },
      { id: "group-2", group: 2 },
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
