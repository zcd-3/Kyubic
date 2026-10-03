import { isDnf } from "../records/solveResult";
import type {
  SolveGroup,
  SolveMethod,
  SolveRecord,
} from "../types/records";
import {
  calculateBestAverage,
  calculateCurrentAverage,
  type BestAverage,
} from "./historyAverages";

export const HISTORY_GROUP_DATA_SCHEMA = "kyubic.solve-group";

export interface HistoryGroupSummary {
  totalSolves: number;
  completedSolves: number;
  dnfSolves: number;
  successRatePercent: number;
  totalPracticeTimeMs: number;
  estimatedPlayTimeMs: number;
  averageResultTimeMs: number | null;
  bestResultTimeMs: number | null;
  currentAo5Ms: BestAverage;
  bestAo5Ms: BestAverage;
  currentAo12Ms: BestAverage;
  bestAo12Ms: BestAverage;
  methodCounts: Record<SolveMethod, number>;
  oldestRecordAt: string | null;
  newestRecordAt: string | null;
}

export interface HistoryGroupDataV1 {
  schema: typeof HISTORY_GROUP_DATA_SCHEMA;
  version: 1;
  exportedAt: string;
  group: SolveGroup;
  description: string;
  recordOrder: "newest-first";
  timeUnit: "milliseconds";
  summary: HistoryGroupSummary;
  records: SolveRecord[];
}

function resultTimeMs(record: SolveRecord): number {
  return record.resultTimeMs ?? record.durationMs;
}

function activeTimeMs(record: SolveRecord): number {
  return (record.inspectionMs ?? 0) + record.durationMs;
}

function estimatePlayTimeMs(records: readonly SolveRecord[]): number {
  const sessionGapMs = 10 * 60 * 1000;
  const chronological = [...records].sort(
    (left, right) =>
      Date.parse(left.completedAt) - Date.parse(right.completedAt),
  );
  let total = 0;
  let previousCompletedAt: number | null = null;
  for (const record of chronological) {
    const active = activeTimeMs(record);
    const completedAt = Date.parse(record.completedAt);
    total += active;
    if (previousCompletedAt !== null) {
      const gap = Math.max(
        completedAt - active - previousCompletedAt,
        0,
      );
      if (gap <= sessionGapMs) {
        total += gap;
      }
    }
    previousCompletedAt = completedAt;
  }
  return total;
}

export function formatAccumulatedTime(valueMs: number): string {
  const totalSeconds = Math.round(valueMs / 1000);
  if (totalSeconds < 60) {
    return `${(valueMs / 1000).toFixed(2)} 秒`;
  }
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} 分 ${seconds} 秒`;
  }
  const minutes = totalMinutes % 60;
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    return `${totalHours} 小时 ${minutes} 分 ${seconds} 秒`;
  }
  return `${Math.floor(totalHours / 24)} 天 ${totalHours % 24} 小时 ${minutes} 分`;
}

export function summarizeHistoryGroup(
  records: readonly SolveRecord[],
): HistoryGroupSummary {
  const completedTimes = records
    .filter((record) => !isDnf(record))
    .map(resultTimeMs);
  const completedSolves = completedTimes.length;

  return {
    totalSolves: records.length,
    completedSolves,
    dnfSolves: records.length - completedSolves,
    successRatePercent:
      records.length === 0
        ? 0
        : Math.round((completedSolves / records.length) * 1000) / 10,
    totalPracticeTimeMs: records.reduce(
      (total, record) => total + activeTimeMs(record),
      0,
    ),
    estimatedPlayTimeMs: estimatePlayTimeMs(records),
    averageResultTimeMs:
      completedSolves === 0
        ? null
        : completedTimes.reduce((sum, time) => sum + time, 0) /
          completedSolves,
    bestResultTimeMs:
      completedSolves === 0 ? null : Math.min(...completedTimes),
    currentAo5Ms: calculateCurrentAverage(records, 5),
    bestAo5Ms: calculateBestAverage(records, 5),
    currentAo12Ms: calculateCurrentAverage(records, 12),
    bestAo12Ms: calculateBestAverage(records, 12),
    methodCounts: {
      cfop: records.filter((record) => record.method === "cfop").length,
      roux: records.filter((record) => record.method === "roux").length,
      bld: records.filter((record) => record.method === "bld").length,
    },
    oldestRecordAt: records.at(-1)?.completedAt ?? null,
    newestRecordAt: records[0]?.completedAt ?? null,
  };
}

function sortNewestFirst(records: readonly SolveRecord[]): SolveRecord[] {
  return [...records].sort(
    (left, right) =>
      Date.parse(right.completedAt) - Date.parse(left.completedAt),
  );
}

export function createHistoryGroupData(
  group: SolveGroup,
  records: readonly SolveRecord[],
  exportedAt = new Date().toISOString(),
): HistoryGroupDataV1 {
  const groupRecords = sortNewestFirst(records).map((record) => ({
    ...structuredClone(record),
    group,
  }));
  return {
    schema: HISTORY_GROUP_DATA_SCHEMA,
    version: 1,
    exportedAt,
    group,
    description:
      "Kyubic 单组完整求解记录。summary 是聚合数据，records 是可重新导入的原始记录；所有以 Ms 结尾的时间字段单位均为毫秒。",
    recordOrder: "newest-first",
    timeUnit: "milliseconds",
    summary: summarizeHistoryGroup(groupRecords),
    records: groupRecords,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidRecord(value: unknown): value is SolveRecord {
  if (!isObject(value)) {
    return false;
  }
  const input = value.input;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    ["cfop", "roux", "bld"].includes(String(value.method)) &&
    (value.outcome === undefined ||
      value.outcome === "completed" ||
      value.outcome === "dnf") &&
    typeof value.scramble === "string" &&
    typeof value.solutionAlg === "string" &&
    isFiniteNumber(value.inspectionMs) &&
    isFiniteNumber(value.durationMs) &&
    (value.resultTimeMs === undefined ||
      isFiniteNumber(value.resultTimeMs)) &&
    isObject(input) &&
    Array.isArray(value.moves) &&
    value.moves.every(
      (move) =>
        isObject(move) &&
        typeof move.move === "string" &&
        isFiniteNumber(move.index) &&
        isFiniteNumber(move.tMs),
    ) &&
    Array.isArray(value.steps) &&
    value.steps.every(
      (step) =>
        isObject(step) &&
        typeof step.id === "string" &&
        typeof step.label === "string" &&
        isFiniteNumber(step.durationMs) &&
        isFiniteNumber(step.inspectMs) &&
        isFiniteNumber(step.executeMs) &&
        typeof step.skipped === "boolean",
    ) &&
    Array.isArray(value.pauses) &&
    Array.isArray(value.diagnostics) &&
    value.diagnostics.every((item) => typeof item === "string") &&
    typeof value.completedAt === "string" &&
    !Number.isNaN(Date.parse(value.completedAt))
  );
}

export function parseHistoryGroupData(
  value: unknown,
  targetGroup: SolveGroup,
): SolveRecord[] {
  if (!isObject(value)) {
    throw new Error("记录文件格式无效");
  }
  if (
    value.schema !== HISTORY_GROUP_DATA_SCHEMA ||
    value.version !== 1 ||
    !Array.isArray(value.records)
  ) {
    throw new Error("不是受支持的 Kyubic 组别记录文件");
  }
  if (!value.records.every(isValidRecord)) {
    throw new Error("记录文件包含无效记录");
  }
  const ids = new Set<string>();
  for (const record of value.records) {
    if (ids.has(record.id)) {
      throw new Error(`记录文件包含重复 ID：${record.id}`);
    }
    ids.add(record.id);
  }
  return sortNewestFirst(value.records).map((record) => ({
    ...structuredClone(record),
    group: targetGroup,
  }));
}
