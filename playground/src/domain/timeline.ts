import type {
  ReplaySegment,
  TimedMove,
} from "./replayTypes";

export const DEFAULT_VISUAL_TURN_DURATION_MS = 180;

export interface MoveIndexer {
  indexToMoveStartTimestamp(index: number): number;
  moveDuration(index: number): number;
}

export function buildReplaySegments(
  moves: TimedMove[],
  indexer: MoveIndexer,
  visualTurnDurationMs = DEFAULT_VISUAL_TURN_DURATION_MS,
): ReplaySegment[] {
  return moves.map((move, index) => {
    const previousTimestampMs =
      index === 0 ? 0 : moves[index - 1].timestampMs;
    const availableDurationMs = move.timestampMs - previousTimestampMs;
    const realVisualDurationMs = Math.min(
      visualTurnDurationMs,
      Math.max(availableDurationMs, 0),
    );
    const cubingStartMs = Number(
      indexer.indexToMoveStartTimestamp(index),
    );
    const cubingDurationMs = Number(indexer.moveDuration(index));

    return {
      moveIndex: index,
      notation: move.notation,
      realVisualStartMs: move.timestampMs - realVisualDurationMs,
      realEndMs: move.timestampMs,
      cubingStartMs,
      cubingEndMs: cubingStartMs + cubingDurationMs,
    };
  });
}

export function realTimeToCubingTime(
  realTimeMs: number,
  segments: ReplaySegment[],
): number {
  if (segments.length === 0) {
    return 0;
  }

  let lastCompletedCubingTimeMs = 0;

  for (const segment of segments) {
    if (segment.realEndMs === 0 && realTimeMs >= 0) {
      lastCompletedCubingTimeMs = segment.cubingEndMs;
      continue;
    }

    if (realTimeMs < segment.realVisualStartMs) {
      return lastCompletedCubingTimeMs;
    }

    if (realTimeMs < segment.realEndMs) {
      const realDurationMs =
        segment.realEndMs - segment.realVisualStartMs;

      if (realDurationMs <= 0) {
        return segment.cubingEndMs;
      }

      const progress =
        (realTimeMs - segment.realVisualStartMs) / realDurationMs;

      return (
        segment.cubingStartMs +
        progress * (segment.cubingEndMs - segment.cubingStartMs)
      );
    }

    lastCompletedCubingTimeMs = segment.cubingEndMs;
  }

  return lastCompletedCubingTimeMs;
}
