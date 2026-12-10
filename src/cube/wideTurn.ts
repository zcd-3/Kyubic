import type { CubeRotation, CubeRotationAxis, Face, WideFace, WideTurn } from "../types/moves";
import { formatTurn, parseCubeRotation } from "./cubeRotation";
import { normalizeMove } from "./moveNormalizer";

const WIDE_FROM_OPPOSITE: Partial<Record<Face, readonly [WideFace, CubeRotationAxis, 1 | -1]>> = {
  L: ["r", "x", 1],
  R: ["l", "x", -1],
  D: ["u", "y", 1],
  U: ["d", "y", -1],
  B: ["f", "z", 1],
  F: ["b", "z", -1],
};

export function isWideTurn(move: string): move is WideTurn {
  return /^[rludfb](?:'|2)?$/.test(move);
}

export function wideTurnFromParts(rotation: CubeRotation, layer: string): WideTurn | null {
  const { family, amount } = normalizeMove(layer);
  const parts = WIDE_FROM_OPPOSITE[family];
  if (!parts) {
    return null;
  }
  const [wide, axis, sign] = parts;
  const bodyTurn = parseCubeRotation(rotation);
  const expectedAmount = amount === 2 ? 2 : amount * sign;
  return bodyTurn.axis === axis && bodyTurn.amount === expectedAmount
    ? formatTurn(wide, amount)
    : null;
}
