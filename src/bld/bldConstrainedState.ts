import { KPattern, type KPatternData, type KPuzzle } from "cubing/kpuzzle";
import {
  getCornerBufferPosition,
  getEdgeBufferPosition,
} from "./bldEncoder";
import type {
  BldCodeLengthLimit,
  BldScrambleFilter,
  BldSettingsV2,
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

function codeUnits(targetCount: number): number {
  return Math.ceil(targetCount / 2);
}

function chooseShapePair(
  filter: BldScrambleFilter,
  limit: BldCodeLengthLimit,
  random: () => number,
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
      const length = codeUnits(corners.targetCount) +
        codeUnits(edges.targetCount);
      if (
        corners.parity !== edges.parity ||
        length === 0 ||
        length > limit
      ) {
        continue;
      }
      const weight = corners.weight * edges.weight;
      totalWeight += weight;
      pairs.push({ corners, edges, weight });
    }
  }
  if (pairs.length === 0) {
    throw new Error(`不存在 code 长度不超过 ${limit} 的合法盲拧状态`);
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
  settings: BldSettingsV2,
  limit: BldCodeLengthLimit,
  random: () => number = Math.random,
): KPattern {
  if (limit === 0) {
    throw new Error("受约束盲拧状态需要有效的 code 长度上限");
  }
  const pair = chooseShapePair(filter, limit, random);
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
