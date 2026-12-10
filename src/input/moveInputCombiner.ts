import { normalizeMove } from "../cube/moveNormalizer";
import type { MoveInputEvent, TimedMove } from "../types/moves";

export const DOUBLE_TURN_COMBINE_WINDOW_MS = 180;
export const SLICE_MOVE_COMBINE_WINDOW_MS = 125;

function eventTime(event: MoveInputEvent): number {
  return event.effectiveAt ?? event.receivedAt;
}

function laterOptionalValue(
  first: number | undefined,
  second: number | undefined,
): number | undefined {
  if (first === undefined) {
    return second;
  }
  if (second === undefined) {
    return first;
  }
  return Math.max(first, second);
}

export function combineSimultaneousSliceMoves(
  first: MoveInputEvent,
  second: MoveInputEvent,
): MoveInputEvent | null {
  const separationMs = first.sourceTimestampMs !== undefined &&
      second.sourceTimestampMs !== undefined
    ? second.sourceTimestampMs - first.sourceTimestampMs
    : eventTime(second) - eventTime(first);
  if (
    first.source !== second.source ||
    Math.abs(separationMs) > SLICE_MOVE_COMBINE_WINDOW_MS
  ) {
    return null;
  }

  const firstMove = normalizeMove(first.move);
  const secondMove = normalizeMove(second.move);
  const pair = new Set([
    `${firstMove.family}:${firstMove.amount}`,
    `${secondMove.family}:${secondMove.amount}`,
  ]);
  let move: "M" | "M'" | "S" | "S'" | "E" | "E'" | null = null;

  if (pair.has("R:1") && pair.has("L:-1")) {
    move = "M";
  } else if (pair.has("R:-1") && pair.has("L:1")) {
    move = "M'";
  } else if (pair.has("F:-1") && pair.has("B:1")) {
    move = "S";
  } else if (pair.has("F:1") && pair.has("B:-1")) {
    move = "S'";
  } else if (pair.has("U:1") && pair.has("D:-1")) {
    move = "E";
  } else if (pair.has("U:-1") && pair.has("D:1")) {
    move = "E'";
  }

  if (!move) {
    return null;
  }

  return {
    move,
    receivedAt: Math.max(first.receivedAt, second.receivedAt),
    effectiveAt: Math.max(eventTime(first), eventTime(second)),
    source: second.source,
    sourceTimestampMs: laterOptionalValue(
      first.sourceTimestampMs,
      second.sourceTimestampMs,
    ),
    sequence: laterOptionalValue(first.sequence, second.sequence),
  };
}

export function combineDoubleTurn(
  previous: TimedMove | undefined,
  current: TimedMove,
): TimedMove | null {
  if (
    !previous ||
    current.tMs - previous.tMs > DOUBLE_TURN_COMBINE_WINDOW_MS ||
    current.tMs < previous.tMs ||
    (previous.source !== undefined &&
      current.source !== undefined &&
      previous.source !== current.source)
  ) {
    return null;
  }

  const firstMove = normalizeMove(previous.move);
  const secondMove = normalizeMove(current.move);
  if (
    firstMove.amount === 2 ||
    secondMove.amount === 2 ||
    firstMove.family !== secondMove.family ||
    firstMove.amount !== secondMove.amount
  ) {
    return null;
  }

  return {
    ...current,
    index: previous.index,
    move: `${firstMove.family}2`,
  };
}
