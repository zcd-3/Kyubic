import { KPattern, type KPatternData, type KPuzzle } from "cubing/kpuzzle";
import {
  getCornerBufferPosition,
  getEdgeBufferPosition,
} from "./bldEncoder";
import {
  getBldTargetCodeLength,
  type BldCodeLengthLimit,
  type BldScrambleFilter,
  type BldSettings,
} from "./bldTypes";

type Parity = 0 | 1;

interface OrbitShape {
  cycles: readonly number[];
  bufferCycleLength: number;
  targetCount: number;
  parity: Parity;
  weight: number;
}

interface OrbitState {
  pieces: number[];
  orientation: number[];
}

interface ShapePair {
  corners: OrbitShape;
  edges: OrbitShape;
  weight: number;
}

function factorial(value: number): number {
  let result = 1;
  for (let factor = 2; factor <= value; factor += 1) {
    result *= factor;
  }
  return result;
}

function partitions(total: number, minimum = 1): number[][] {
  if (total === 0) {
    return [[]];
  }
  const result: number[][] = [];
  for (let first = minimum; first <= total; first += 1) {
    for (const rest of partitions(total - first, first)) {
      result.push([first, ...rest]);
    }
  }
  return result;
}

function permutationCount(cycles: readonly number[]): number {
  const repeats = new Map<number, number>();
  for (const length of cycles) {
    repeats.set(length, (repeats.get(length) ?? 0) + 1);
  }
  let count = factorial(cycles.reduce((sum, length) => sum + length, 0));
  for (const [length, repeat] of repeats) {
    count /= length ** repeat * factorial(repeat);
  }
  return count;
}

function enumerateOrbitShapes(size: number, orientationBase: number): OrbitShape[] {
  const result: OrbitShape[] = [];
  for (const cycles of partitions(size)) {
    const totalPermutations = permutationCount(cycles);
    const distinctLengths = [...new Set(cycles)];
    const targetBase = cycles.reduce(
      (sum, length) => sum + (length > 1 ? length + 1 : 0),
      0,
    );
    const orientationWeight = cycles.reduce(
      (weight, length) =>
        length > 1 ? weight * orientationBase ** (length - 1) : weight,
      1,
    );
    const parity = ((size - cycles.length) & 1) as Parity;

    for (const bufferCycleLength of distinctLengths) {
      const repetitions = cycles.filter(
        (length) => length === bufferCycleLength,
      ).length;
      const bufferPermutationCount =
        totalPermutations * bufferCycleLength * repetitions / size;
      result.push({
        cycles,
        bufferCycleLength,
        targetCount:
          targetBase - (bufferCycleLength > 1 ? 2 : 0),
        parity,
        weight: bufferPermutationCount * orientationWeight,
      });
    }
  }
  return result;
}

const CORNER_SHAPES = enumerateOrbitShapes(8, 3);
const EDGE_SHAPES = enumerateOrbitShapes(12, 2);

function chooseShapePair(
  filter: BldScrambleFilter,
  limit: BldCodeLengthLimit,
  random: () => number,
  exact: boolean,
): ShapePair {
  const pairs: ShapePair[] = [];
  let totalWeight = 0;
  for (const corners of CORNER_SHAPES) {
    if (filter === "corners-solved" && corners.targetCount !== 0) {
      continue;
    }
    for (const edges of EDGE_SHAPES) {
      if (filter === "edges-solved" && edges.targetCount !== 0) {
        continue;
      }
      const length = getBldTargetCodeLength(
        edges.targetCount,
        corners.targetCount,
      );
      if (
        corners.parity !== edges.parity ||
        length === 0 ||
        (exact ? length !== limit : length > limit)
      ) {
        continue;
      }
      const weight = corners.weight * edges.weight;
      totalWeight += weight;
      pairs.push({ corners, edges, weight });
    }
  }
  if (pairs.length === 0) {
    throw new Error(
      exact
        ? `不存在 code 长度等于 ${limit} 的合法盲拧状态`
        : `不存在 code 长度不超过 ${limit} 的合法盲拧状态`,
    );
  }
  let selected = random() * totalWeight;
  for (const pair of pairs) {
    selected -= pair.weight;
    if (selected < 0) {
      return pair;
    }
  }
  return pairs[pairs.length - 1];
}

function shuffle(values: number[], random: () => number): void {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [values[index], values[other]] = [values[other], values[index]];
  }
}

function permutationParity(pieces: readonly number[]): Parity {
  let inversions = 0;
  for (let left = 0; left < pieces.length; left += 1) {
    for (let right = left + 1; right < pieces.length; right += 1) {
      if (pieces[left] > pieces[right]) {
        inversions += 1;
      }
    }
  }
  return (inversions & 1) as Parity;
}

function buildRandomOrbitState(
  size: number,
  orientationBase: number,
  random: () => number,
): OrbitState {
  const pieces = Array.from({ length: size }, (_, index) => index);
  const orientation = Array<number>(size).fill(0);
  shuffle(pieces, random);
  let orientationSum = 0;
  for (let index = 0; index < size - 1; index += 1) {
    orientation[index] = Math.floor(random() * orientationBase);
    orientationSum += orientation[index];
  }
  orientation[size - 1] =
    (orientationBase - orientationSum % orientationBase) % orientationBase;
  return { pieces, orientation };
}

function solvedOrbitState(size: number): OrbitState {
  return {
    pieces: Array.from({ length: size }, (_, index) => index),
    orientation: Array<number>(size).fill(0),
  };
}

function isSolvedOrbit(state: OrbitState): boolean {
  return state.pieces.every((piece, position) => piece === position) &&
    state.orientation.every((value) => value === 0);
}

export function createUnrestrictedBldState(
  kpuzzle: KPuzzle,
  filter: BldScrambleFilter,
  random: () => number,
): KPattern {
  while (true) {
    const corners = filter === "corners-solved"
      ? solvedOrbitState(8)
      : buildRandomOrbitState(8, 3, random);
    const edges = filter === "edges-solved"
      ? solvedOrbitState(12)
      : buildRandomOrbitState(12, 2, random);
    if (permutationParity(corners.pieces) !== permutationParity(edges.pieces)) {
      const pieces = filter === "edges-solved" ? corners.pieces : edges.pieces;
      [pieces[0], pieces[1]] = [pieces[1], pieces[0]];
    }
    if (isSolvedOrbit(corners) && isSolvedOrbit(edges)) {
      continue;
    }
    const data = structuredClone(
      kpuzzle.defaultPattern().patternData,
    ) as KPatternData;
    data.CORNERS = corners;
    data.EDGES = edges;
    return new KPattern(kpuzzle, data);
  }
}

function buildOrbitState(
  size: number,
  orientationBase: number,
  bufferPosition: number,
  shape: OrbitShape,
  random: () => number,
): OrbitState {
  const pieces = Array.from({ length: size }, (_, index) => index);
  const orientation = Array<number>(size).fill(0);
  const available = pieces.filter((position) => position !== bufferPosition);
  shuffle(available, random);

  const remainingCycles = [...shape.cycles];
  remainingCycles.splice(
    remainingCycles.indexOf(shape.bufferCycleLength),
    1,
  );
  const cycles: number[][] = [];
  if (shape.bufferCycleLength > 1) {
    cycles.push([
      bufferPosition,
      ...available.splice(0, shape.bufferCycleLength - 1),
    ]);
  }
  for (const length of remainingCycles) {
    const cycle = available.splice(0, length);
    if (length > 1) {
      cycles.push(cycle);
    }
  }

  for (const cycle of cycles) {
    let orientationSum = 0;
    for (let index = 0; index < cycle.length; index += 1) {
      pieces[cycle[index]] = cycle[(index + 1) % cycle.length];
      if (index < cycle.length - 1) {
        const value = Math.floor(random() * orientationBase);
        orientation[cycle[index]] = value;
        orientationSum += value;
      } else {
        orientation[cycle[index]] =
          (orientationBase - orientationSum % orientationBase) %
          orientationBase;
      }
    }
  }
  return { pieces, orientation };
}

export function createConstrainedBldState(
  kpuzzle: KPuzzle,
  filter: BldScrambleFilter,
  settings: BldSettings,
  limit: BldCodeLengthLimit,
  random: () => number = Math.random,
): KPattern {
  return createBldState(kpuzzle, filter, settings, limit, random, false);
}

export function createExactBldState(
  kpuzzle: KPuzzle,
  filter: BldScrambleFilter,
  settings: BldSettings,
  length: BldCodeLengthLimit,
  random: () => number = Math.random,
): KPattern {
  return createBldState(kpuzzle, filter, settings, length, random, true);
}

function createBldState(
  kpuzzle: KPuzzle,
  filter: BldScrambleFilter,
  settings: BldSettings,
  length: BldCodeLengthLimit,
  random: () => number,
  exact: boolean,
): KPattern {
  const pair = chooseShapePair(filter, length, random, exact);
  const data = structuredClone(
    kpuzzle.defaultPattern().patternData,
  ) as KPatternData;
  data.CORNERS = buildOrbitState(
    8,
    3,
    getCornerBufferPosition(settings.cornerBuffer),
    pair.corners,
    random,
  );
  data.EDGES = buildOrbitState(
    12,
    2,
    getEdgeBufferPosition(settings.edgeBuffer),
    pair.edges,
    random,
  );
  return new KPattern(kpuzzle, data);
}
