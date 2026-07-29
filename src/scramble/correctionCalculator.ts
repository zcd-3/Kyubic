import { normalizeMove } from "../cube/moveNormalizer";

export function simplifyMoves(moves: string[]): string[] {
  const simplified: Array<{ family: string; quarterTurns: number }> = [];

  for (const move of moves) {
    const normalized = normalizeMove(move);
    const quarterTurns =
      normalized.amount === -1 ? 3 : normalized.amount;
    const previous = simplified.at(-1);

    if (previous?.family !== normalized.family) {
      simplified.push({
        family: normalized.family,
        quarterTurns,
      });
      continue;
    }

    previous.quarterTurns =
      (previous.quarterTurns + quarterTurns) % 4;
    if (previous.quarterTurns === 0) {
      simplified.pop();
    }
  }

  return simplified.map(({ family, quarterTurns }) => {
    if (quarterTurns === 1) {
      return family;
    }
    if (quarterTurns === 2) {
      return `${family}2`;
    }
    return `${family}'`;
  });
}

export function calculateCorrection(
  deviationMoves: string[],
): string[] {
  return simplifyMoves(deviationMoves)
    .reverse()
    .map((move) => {
      const normalized = normalizeMove(move);
      if (normalized.amount === 2) {
        return `${normalized.family}2`;
      }
      return normalized.amount === 1
        ? `${normalized.family}'`
        : normalized.family;
    });
}
