import { Alg } from "cubing/alg";

export function simplifyMoves(moves: string[]): string[] {
  if (moves.length === 0) {
    return [];
  }

  const simplified = new Alg(moves.join(" "))
    .simplify({ cancel: true })
    .toString()
    .trim();
  return simplified ? simplified.split(/\s+/) : [];
}

export function calculateCorrection(
  deviationMoves: string[],
): string[] {
  if (deviationMoves.length === 0) {
    return [];
  }

  const correction = new Alg(deviationMoves.join(" "))
    .simplify({ cancel: true })
    .invert()
    .toString()
    .trim();
  return correction ? correction.split(/\s+/) : [];
}
