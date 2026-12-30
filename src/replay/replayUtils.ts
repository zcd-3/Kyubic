import type { TimedMove } from "../types/moves";
import type { SolveRecord } from "../types/records";
import { TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";

export interface ReplaySegment {
  moveIndex: number;
  realVisualStartMs: number;
  realEndMs: number;
  cubingStartMs: number;
  cubingEndMs: number;
}

export interface ReplayMoveIndexer {
  indexToMoveStartTimestamp(index: number): number;
  moveDuration(index: number): number;
}

export const VISUAL_TURN_DURATION_MS = TURN_ANIMATION_DURATION_MS;

export function getReplayCumulativeTimeMs(
  record: Pick<SolveRecord, "method" | "inspectionMs">,
  solveTimeMs: number,
): number {
  return Math.max(solveTimeMs, 0) +
    (record.method === "bld" ? record.inspectionMs : 0);
}

export function buildReplaySegments(
  moves: TimedMove[],
  indexer: ReplayMoveIndexer,
): ReplaySegment[] {
  const firstPositiveIndex = moves.findIndex((move) => move.tMs > 0);
  const leadingZeroCount =
    firstPositiveIndex === -1 ? moves.length : firstPositiveIndex;
  const firstPositiveTimeMs =
    firstPositiveIndex === -1 ? null : moves[firstPositiveIndex].tMs;
  const leadingMoveDurationMs =
    leadingZeroCount === 0
      ? 0
      : firstPositiveTimeMs === null
        ? VISUAL_TURN_DURATION_MS
        : Math.min(
            VISUAL_TURN_DURATION_MS,
            firstPositiveTimeMs / (leadingZeroCount + 1),
          );
  let previousVisualEndMs = 0;

  return moves.map((move, index) => {
    let realVisualStartMs: number;
    let realEndMs: number;

    if (index < leadingZeroCount) {
      realVisualStartMs = previousVisualEndMs;
      realEndMs = realVisualStartMs + leadingMoveDurationMs;
    } else {
      const previousTimestampMs =
        index === 0 ? 0 : moves[index - 1].tMs;
      const availableDurationMs = move.tMs - previousTimestampMs;
      const visualDurationMs = Math.min(
        VISUAL_TURN_DURATION_MS,
        Math.max(availableDurationMs, 0),
      );
      realEndMs = move.tMs;
      realVisualStartMs = Math.min(
        Math.max(realEndMs - visualDurationMs, previousVisualEndMs),
        realEndMs,
      );
    }

    previousVisualEndMs = Math.max(previousVisualEndMs, realEndMs);
    const cubingStartMs = Number(
      indexer.indexToMoveStartTimestamp(index),
    );
    const cubingDurationMs = Number(indexer.moveDuration(index));

    return {
      moveIndex: index,
      realVisualStartMs,
      realEndMs,
      cubingStartMs,
      cubingEndMs: cubingStartMs + cubingDurationMs,
    };
  });
}

export function realTimeToCubingTime(
  realTimeMs: number,
  segments: ReplaySegment[],
): number {
  let lastCompletedCubingTimeMs = 0;

  for (const segment of segments) {
    if (realTimeMs < segment.realVisualStartMs) {
      return lastCompletedCubingTimeMs;
    }

    if (realTimeMs < segment.realEndMs) {
      const durationMs =
        segment.realEndMs - segment.realVisualStartMs;
      if (durationMs <= 0) {
        return segment.cubingEndMs;
      }
      const progress =
        (realTimeMs - segment.realVisualStartMs) / durationMs;
      return (
        segment.cubingStartMs +
        progress * (segment.cubingEndMs - segment.cubingStartMs)
      );
    }

    lastCompletedCubingTimeMs = segment.cubingEndMs;
  }

  return lastCompletedCubingTimeMs;
}

export function findReplayMoveIndexByTime(
  segments: ReplaySegment[],
  timeMs: number,
): number {
  let result = -1;
  for (const segment of segments) {
    if (segment.realVisualStartMs <= timeMs) {
      result = segment.moveIndex;
    } else {
      break;
    }
  }
  return result;
}

export function findMoveIndexByTime(
  moves: TimedMove[],
  timeMs: number,
): number {
  let result = -1;
  for (let index = 0; index < moves.length; index += 1) {
    if (moves[index].tMs <= timeMs) {
      result = index;
    } else {
      break;
    }
  }
  return result;
}

export function formatTime(
  valueMs: number,
  fractionDigits = 2,
  style: "units" | "clock" = "units",
): string {
  const unitsPerSecond = 10 ** fractionDigits;
  const roundedUnits = Math.round(valueMs * unitsPerSecond / 1000);
  if (roundedUnits < 60 * unitsPerSecond) {
    const seconds = (roundedUnits / unitsPerSecond).toFixed(fractionDigits);
    return style === "clock" ? seconds : `${seconds}s`;
  }

  const minutes = Math.floor(roundedUnits / (60 * unitsPerSecond));
  const seconds = (
    (roundedUnits % (60 * unitsPerSecond)) /
    unitsPerSecond
  )
    .toFixed(fractionDigits)
    .padStart(fractionDigits + 3, "0");
  return style === "clock" ? `${minutes}:${seconds}` : `${minutes}m ${seconds}s`;
}

export function formatTps(
  moveCount: number,
  durationMs: number,
): string {
  if (moveCount <= 0 || durationMs <= 0) {
    return "—";
  }
  return (moveCount / (durationMs / 1000)).toFixed(2);
}
