import type { CubeState } from "../cube/cubeTypes";
import type { KPuzzle } from "cubing/kpuzzle";
import type {
  CfopFrame,
  CfopStateSnapshot,
  PieceTarget,
} from "./cfopTypes";

interface OrbitPatternData {
  pieces: readonly number[];
  orientation: readonly number[];
}

const orientationCorrections = new WeakMap<
  KPuzzle,
  ReadonlyMap<string, string>
>();

function centerKey(cubeState: CubeState): string {
  return orbitData(cubeState, "CENTERS").pieces.join(",");
}

function invertRotationMoves(moves: readonly string[]): string {
  return [...moves]
    .reverse()
    .map((move) => `${move}'`)
    .join(" ");
}

function buildOrientationCorrections(
  kpuzzle: KPuzzle,
): ReadonlyMap<string, string> {
  const corrections = new Map<string, string>();
  const queue: Array<{
    state: CubeState;
    moves: string[];
  }> = [{ state: kpuzzle.defaultPattern(), moves: [] }];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    const key = centerKey(current.state);
    if (corrections.has(key)) {
      continue;
    }
    corrections.set(key, invertRotationMoves(current.moves));
    for (const move of ["x", "y", "z"]) {
      queue.push({
        state: current.state.applyMove(move),
        moves: [...current.moves, move],
      });
    }
  }

  return corrections;
}

function normalizePuzzleOrientation(cubeState: CubeState): CubeState {
  let corrections = orientationCorrections.get(cubeState.kpuzzle);
  if (!corrections) {
    corrections = buildOrientationCorrections(cubeState.kpuzzle);
    orientationCorrections.set(cubeState.kpuzzle, corrections);
  }
  const correction = corrections.get(centerKey(cubeState));
  return correction ? cubeState.applyAlg(correction) : cubeState;
}

function orbitData(
  cubeState: CubeState,
  orbit: PieceTarget["orbit"] | "CENTERS",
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
  const orientedState = normalizePuzzleOrientation(cubeState);
  const crossComplete = frame.crossEdges.every((target) =>
    targetSolved(orientedState, target),
  );
  const solvedF2LSlots = crossComplete
    ? frame.f2lSlots
        .filter(
          (candidate) =>
            targetSolved(orientedState, candidate.corner) &&
            targetSolved(orientedState, candidate.edge),
        )
        .map((candidate) => candidate.id)
    : [];
  const f2lComplete =
    crossComplete &&
    solvedF2LSlots.length === frame.f2lSlots.length;
  const ollComplete =
    f2lComplete &&
    frame.lastLayerEdges.every((target) => {
      const data = orbitData(orientedState, target.orbit);
      return data.orientation[target.position] === 0;
    }) &&
    frame.lastLayerCorners.every((target) => {
      const data = orbitData(orientedState, target.orbit);
      return data.orientation[target.position] === 0;
    });

  return {
    crossComplete,
    solvedF2LSlots,
    ollComplete,
    solved: orientedState.experimentalIsSolved({
      ignorePuzzleOrientation: true,
      ignoreCenterOrientation: true,
    }),
  };
}
