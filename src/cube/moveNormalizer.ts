import type { Face, NormalizedMove } from "../types/moves";

const MOVE_PATTERN = /^([UDLRFBMSE])(2'?|')?$/;

export function normalizeMove(value: string): NormalizedMove {
  const notation = value.trim();
  const match = MOVE_PATTERN.exec(notation);

  if (!match) {
    throw new Error(`不支持的转动：${value}`);
  }

  const family = match[1] as Face;
  const suffix = match[2] ?? "";
  const amount: -1 | 1 | 2 = suffix.startsWith("2")
    ? 2
    : suffix === "'"
      ? -1
      : 1;

  return { family, amount, notation };
}

export function movesMatch(
  left: string,
  right: string,
): boolean {
  const a = normalizeMove(left);
  const b = normalizeMove(right);
  return a.family === b.family && a.amount === b.amount;
}
