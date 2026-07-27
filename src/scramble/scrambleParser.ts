import { normalizeMove } from "../cube/moveNormalizer";
import type { ScrambleToken } from "../types/scramble";

export function parseScramble(value: string): ScrambleToken[] {
  const notations = value.trim().split(/\s+/).filter(Boolean);

  if (notations.length === 0) {
    throw new Error("请输入至少一个打乱动作");
  }

  return notations.map((notation) => {
    normalizeMove(notation);
    return {
      notation,
      status: "remaining",
    };
  });
}
