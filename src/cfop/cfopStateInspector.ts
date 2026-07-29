import type { CubeState } from "../cube/cubeTypes";
import type {
  CfopFrame,
  CfopStateSnapshot,
  PieceTarget,
} from "./cfopTypes";

interface OrbitPatternData {
  pieces: readonly number[];
  orientation: readonly number[];
}

function orbitData(
  cubeState: CubeState,
  orbit: PieceTarget["orbit"],
): OrbitPatternData {
  return cubeState.patternData[orbit] as OrbitPatternData;
}

function targetSolved(
  cubeState: CubeState,
  target: PieceTarget,
): boolean {
  const data = orbitData(cubeState, target.orbit);
  return (
    data.pieces[target.position] === target.piece &&
    data.orientation[target.position] === target.orientation
  );
}

export function inspectCfopState(
  cubeState: CubeState,
  frame: CfopFrame,
): CfopStateSnapshot {
  const crossComplete = frame.crossEdges.every((target) =>
    targetSolved(cubeState, target),
  );
  const solvedF2LSlots = crossComplete
    ? frame.f2lSlots
        .filter(
          (candidate) =>
            targetSolved(cubeState, candidate.corner) &&
            targetSolved(cubeState, candidate.edge),
        )
        .map((candidate) => candidate.id)
    : [];
  const f2lComplete =
    crossComplete &&
    solvedF2LSlots.length === frame.f2lSlots.length;
  const ollComplete =
    f2lComplete &&
    frame.lastLayerEdges.every((target) => {
      const data = orbitData(cubeState, target.orbit);
      return data.orientation[target.position] === 0;
    }) &&
    frame.lastLayerCorners.every((target) => {
      const data = orbitData(cubeState, target.orbit);
      return data.orientation[target.position] === 0;
    });

  return {
    crossComplete,
    solvedF2LSlots,
    ollComplete,
    solved: cubeState.experimentalIsSolved({
      ignorePuzzleOrientation: true,
      ignoreCenterOrientation: true,
    }),
  };
}

