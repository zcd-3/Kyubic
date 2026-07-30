import type { CubeState } from "../cube/cubeTypes";

interface OrbitPatternData {
  pieces: readonly number[];
  orientation: readonly number[];
}

function orbitData(
  state: CubeState,
  orbit: "EDGES" | "CORNERS",
): OrbitPatternData {
  return state.patternData[orbit] as OrbitPatternData;
}

function orbitSolved(data: OrbitPatternData): boolean {
  return data.pieces.every(
    (piece, position) =>
      piece === position && data.orientation[position] === 0,
  );
}

export function areBldEdgesSolved(state: CubeState): boolean {
  return orbitSolved(orbitData(state, "EDGES"));
}

export function areBldCornersSolved(state: CubeState): boolean {
  return orbitSolved(orbitData(state, "CORNERS"));
}
