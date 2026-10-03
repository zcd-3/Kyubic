import { describe, expect, it } from "vitest";
import type { SolveGroup, SolveMethod, SolveRecord } from "../types/records";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { createCfopSteps } from "../cfop/createCfopSteps";
import {
  createHistoryGroupData,
  formatAccumulatedTime,
  parseHistoryGroupData,
  summarizeHistoryGroup,
} from "./historyGroupData";

function record(
  id: string,
  durationMs: number,
  completedAt: string,
  options: {
    group?: SolveGroup;
    method?: SolveMethod;
    outcome?: "completed" | "dnf";
    inspectionMs?: number;
  } = {},
): SolveRecord {
  return {
    id,
    group: options.group ?? 1,
    method: options.method ?? "cfop",
    outcome: options.outcome ?? "completed",
    analysisVersion: 2,
    input: {
      mode: "keyboard",
      source: "keyboard",
      timingSource: "host",
      droppedPacketCount: 0,
    },
    scramble: "R",
    solutionAlg: "R'",
    inspectionMs: options.inspectionMs ?? 0,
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
    diagnostics: [],
    completedAt,
  };
}

describe("history group data", () => {
  it("retains legacy optional fields and legal zero-move DNF boundaries", () => {
    const cfop = record("dnf", 0, "2026-10-03T00:00:00Z", { outcome: "dnf" });
    cfop.moves = [];
    cfop.solutionAlg = "";
    cfop.steps = createCfopSteps([], [], { durationMs: 0, pauses: [], outcome: "dnf" });
    expect(parseHistoryGroupData(createHistoryGroupData(1, [cfop]), 2)[0].steps).toEqual(cfop.steps);
    const bld = { ...cfop, id: "legacy-bld", method: "bld" as const, steps: [], bld: {
      version: 3 as const, settings: structuredClone(DEFAULT_BLD_SETTINGS), scrambleFilter: "manual" as const,
      progress: { version: 1 as const, units: [], trustedThroughMoveIndex: -1 },
    } };
    const { edgeFloatingPosition: _edge, cornerFloatingPosition: _corner, ...legacy } = bld.bld.settings;
    const old = { ...bld, outcome: undefined, bld: { ...bld.bld, settings: { ...legacy, version: 2 as const },
      knowledgeFeedback: { settledAt: 1, issues: [{ cardId: "formula:edge|UF|UR|UL", feedback: "forgotten" as const }] },
    } };
    expect(parseHistoryGroupData(createHistoryGroupData(1, [old]), 2)[0].bld?.settings.version).toBe(2);
  });

  it.each([
    { progress: { version: 1 } },
    { progress: { version: 1, units: [null], trustedThroughMoveIndex: -1 } },
    { progress: { version: 1, units: [], trustedThroughMoveIndex: 2 } },
    { settings: {} },
    { trainingCards: [{}] },
    { knowledgeFeedback: { settledAt: -1, issues: [] } },
    { knowledgeFeedback: { settledAt: 1, issues: [{ cardId: "unknown", feedback: "forgotten" }] } },
  ])("rejects invalid nested BLD data: %j", (patch) => {
    const value = record("bld", 1000, "2026-10-03T00:00:00Z", { method: "bld" });
    value.bld = { version: 3, settings: structuredClone(DEFAULT_BLD_SETTINGS), scrambleFilter: "manual",
      progress: { version: 1, units: [], trustedThroughMoveIndex: -1 } };
    const exported = createHistoryGroupData(1, [value]);
    expect(() => parseHistoryGroupData({ ...exported, records: [{ ...value, bld: { ...value.bld, ...patch } }] }, 1))
      .toThrow("无效记录");
  });
  it("exports an AI-readable summary with lossless records", () => {
    const records = [
      record("five", 0, "2026-09-24T05:00:00.000Z", {
        outcome: "dnf",
        method: "bld",
      }),
      record("four", 4000, "2026-09-24T04:00:00.000Z"),
      record("three", 3000, "2026-09-24T03:00:00.000Z"),
      record("two", 2000, "2026-09-24T02:00:00.000Z"),
      record("one", 1000, "2026-09-24T01:00:00.000Z", {
        inspectionMs: 500,
      }),
    ];

    const summary = summarizeHistoryGroup(records);
    expect(summary).toMatchObject({
      totalSolves: 5,
      completedSolves: 4,
      dnfSolves: 1,
      successRatePercent: 80,
      totalPracticeTimeMs: 10500,
      estimatedPlayTimeMs: 10500,
      averageResultTimeMs: 2500,
      bestResultTimeMs: 1000,
      currentAo5Ms: 3000,
      methodCounts: { cfop: 4, roux: 0, bld: 1 },
      oldestRecordAt: "2026-09-24T01:00:00.000Z",
      newestRecordAt: "2026-09-24T05:00:00.000Z",
    });

    const exported = createHistoryGroupData(
      2,
      records,
      "2026-09-24T06:00:00.000Z",
    );
    expect(exported).toMatchObject({
      schema: "kyubic.solve-group",
      version: 1,
      group: 2,
      recordOrder: "newest-first",
      timeUnit: "milliseconds",
    });
    expect(exported.records).toHaveLength(5);
    expect(exported.records.every((item) => item.group === 2)).toBe(true);
  });

  it("formats accumulated practice time with adaptive units", () => {
    expect(formatAccumulatedTime(12_340)).toBe("12.34 秒");
    expect(formatAccumulatedTime(125_000)).toBe("2 分 5 秒");
    expect(formatAccumulatedTime(3_725_000)).toBe("1 小时 2 分 5 秒");
    expect(formatAccumulatedTime(90_180_000)).toBe("1 天 1 小时 3 分");
  });

  it("includes short between-solve gaps but splits sessions after ten minutes", () => {
    const summary = summarizeHistoryGroup([
      record("third", 10000, "2026-09-24T12:00:00.000Z"),
      record("second", 20000, "2026-09-24T10:03:00.000Z"),
      record("first", 10000, "2026-09-24T10:00:00.000Z"),
    ]);

    expect(summary.totalPracticeTimeMs).toBe(40000);
    expect(summary.estimatedPlayTimeMs).toBe(200000);
  });

  it("validates and retargets imported records to the selected group", () => {
    const exported = createHistoryGroupData(2, [
      record("one", 1000, "2026-09-24T01:00:00.000Z", { group: 2 }),
    ]);

    expect(parseHistoryGroupData(exported, 4)).toMatchObject([
      { id: "one", group: 4 },
    ]);
    expect(() =>
      parseHistoryGroupData({ ...exported, records: [{ id: "bad" }] }, 4),
    ).toThrow("无效记录");
    expect(() =>
      parseHistoryGroupData(
        { ...exported, records: [exported.records[0], exported.records[0]] },
        4,
      ),
    ).toThrow("重复 ID");
  });

  it.each([
    { method: "bld", bld: { version: 3 } },
    { durationMs: -1 },
    { moves: [{ index: -1, move: "R'", tMs: 0 }] },
    { moves: [{ index: 0.5, move: "R'", tMs: 0 }] },
    { moves: [{ index: 0, move: "invalid", tMs: 0 }] },
    { solutionAlg: "invalid" },
    { input: {} },
    { pauses: [{}] },
    { steps: [{ id: "cross", label: "Cross", skipped: false }] },
  ])("rejects a malformed record before importing the batch: %j", (patch) => {
    const good = record("good", 1000, "2026-09-24T01:00:00.000Z");
    const data = createHistoryGroupData(1, [good]);
    const bad = { ...good, id: "bad", ...patch };
    expect(() => parseHistoryGroupData({ ...data, records: [good, bad] }, 1)).toThrow("无效记录");
  });
});
