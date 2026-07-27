import { parseRecordedMoves } from "./parseRecordedMoves";
import type { ReplayData } from "./replayTypes";
import { normalizeSteps } from "./stepMapping";

function asRecord(
  value: unknown,
  errorMessage: string,
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(errorMessage);
  }

  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function firstValidNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return value;
    }
  }

  return null;
}

export function normalizeExtendedSolve(raw: unknown): ReplayData {
  const root = asRecord(raw, "extended 复原数据格式无效");
  const analysis = asRecord(root.analysis, "复原数据缺少 analysis");
  const scrambleObject = asRecord(root.scramble, "复原数据缺少 scramble");
  const scramble = scrambleObject.scramble;

  if (!nonEmptyString(scramble)) {
    throw new Error("复原数据缺少打乱公式");
  }

  const recordedMovesSource = nonEmptyString(analysis.recorded_moves)
    ? analysis.recorded_moves
    : root.solution;

  if (!nonEmptyString(recordedMovesSource)) {
    throw new Error("该复原没有可播放的时间戳序列");
  }

  const moves = parseRecordedMoves(recordedMovesSource);
  const finalMoveTimeMs = moves[moves.length - 1].timestampMs;
  const solvingTimeMs =
    firstValidNumber(
      analysis.solving_time,
      root.time,
      root.timer_time,
      finalMoveTimeMs,
    ) ?? finalMoveTimeMs;

  if (Math.abs(solvingTimeMs - finalMoveTimeMs) > 250) {
    console.warn("复原总时长与最后一个转动时间戳存在明显差异");
  }

  return {
    id: nonEmptyString(root.id) ? root.id : "",
    scramble: scramble.trim(),
    moves,
    moveAlg: moves.map((move) => move.notation).join(" "),
    steps: normalizeSteps(analysis.steps),
    metrics: {
      solvingTimeMs,
      totalRecognitionTimeMs: numberOrZero(
        analysis.total_recognition_time,
      ),
      totalExecutionTimeMs: numberOrZero(analysis.total_execution_time),
      inspectionTimeMs: numberOrZero(root.inspection_time),
      turnsPerSecond: numberOrZero(
        firstValidNumber(
          analysis.turns_per_second,
          root.turns_per_second,
        ),
      ),
    },
  };
}
