import type { CubeRotation, CubeRotationAxis, NormalizedMove } from "../types/moves";

const SLICE_AXES = { M: "x", E: "y", S: "z" } as const;
const AXIS_SLICES = { x: "M", y: "E", z: "S" } as const;

export function isCubeRotation(move: string): move is CubeRotation {
  return /^[xyz](?:'|2)?$/.test(move);
}

export function parseCubeRotation(move: CubeRotation): {
  axis: CubeRotationAxis;
  amount: -1 | 1 | 2;
} {
  return {
    axis: move[0] as CubeRotationAxis,
    amount: move.endsWith("2") ? 2 : move.endsWith("'") ? -1 : 1,
  };
}

export function formatTurn<Family extends string>(
  family: Family,
  amount: number,
): `${Family}${"" | "'" | "2"}` {
  return `${family}${amount === 2 ? "2" : amount < 0 ? "'" : ""}`;
}

export function rotationForSlice({ family, amount }: NormalizedMove): CubeRotation | null {
  if (family !== "M" && family !== "E" && family !== "S") {
    return null;
  }
  const direction = amount === 2 || family === "S" ? amount : -amount;
  return formatTurn(SLICE_AXES[family], direction);
}

export function sliceForRotation(move: CubeRotation): string {
  const { axis, amount } = parseCubeRotation(move);
  const direction = amount === 2 || axis === "z" ? amount : -amount;
  return formatTurn(AXIS_SLICES[axis], direction);
}
