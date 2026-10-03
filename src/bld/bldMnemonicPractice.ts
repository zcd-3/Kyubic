import { KPattern, type KPatternData, type KPuzzle } from "cubing/kpuzzle";
import {
  CORNER_BREAK_PRIORITY,
  EDGE_BREAK_PRIORITY,
  encodeBldState,
  getBldStickerPosition,
} from "./bldEncoder";
import {
  areSameBldPiece,
  getBldCodeLength,
  getBldTargetCodeLength,
  type BldCodeLengthLimit,
  type BldMnemonicPracticeFilter,
  type BldScrambleFilter,
  type BldSettings,
  type BldSolveCode,
} from "./bldTypes";

export function getBldMnemonicPracticeLetters(settings: BldSettings): BldMnemonicPracticeFilter {
  const letters = (mapping: Record<string, string>, buffer: string) =>
    Object.entries(mapping).filter(([sticker]) => !areSameBldPiece(sticker, buffer))
      .map(([, letter]) => letter).sort();
  return {
    edges: letters(settings.letters.edges, settings.edgeBuffer),
    corners: letters(settings.letters.corners, settings.cornerBuffer),
  };
}

export function matchesBldMnemonicStarts(
  code: Pick<BldSolveCode, "edges" | "corners">,
  starts: BldMnemonicPracticeFilter,
): boolean {
  return (["edges", "corners"] as const).every((orbit) =>
    code[orbit].every((letter, index, letters) =>
      index % 2 === 1 || index + 1 === letters.length || starts[orbit].includes(letter)
    )
  );
}

function normalizeBldMnemonicStarts(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.some(
    (letter) => typeof letter !== "string" || !/^[A-Z]$/.test(letter),
  )) {
    return undefined;
  }
  return [...new Set(value as string[])].sort();
}

export function normalizeBldMnemonicPractice(value: unknown): BldMnemonicPracticeFilter | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Partial<BldMnemonicPracticeFilter>;
  const edges = normalizeBldMnemonicStarts(candidate.edges);
  const corners = normalizeBldMnemonicStarts(candidate.corners);
  return edges && corners ? { edges, corners } : undefined;
}

export function isUnrestrictedBldMnemonicPractice(
  filter: BldScrambleFilter,
  settings: BldSettings,
  starts: BldMnemonicPracticeFilter,
): boolean {
  const available = getBldMnemonicPracticeLetters(settings);
  return (filter === "edges-solved" ||
      available.edges.every((letter) => starts.edges.includes(letter))) &&
    (filter === "corners-solved" ||
      available.corners.every((letter) => starts.corners.includes(letter)));
}

interface MnemonicTarget {
  position: number;
  stickerIndex: number;
  letter: string;
}

interface TargetPosition {
  position: number;
  priority: number;
  priorityTarget: MnemonicTarget;
  targets: MnemonicTarget[];
}

interface OrbitLayout {
  bufferTargets: number;
  cycles: number[];
}

function shuffled<T>(values: readonly T[], random: () => number): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function enumerateOrbitLayouts(
  targetCount: number,
  positionCount: number,
): OrbitLayout[] {
  const layouts: OrbitLayout[] = [];
  const addCycles = (
    remainingTargets: number,
    remainingPositions: number,
    cycles: number[],
    bufferTargets: number,
  ): void => {
    if (remainingTargets === 0) {
      layouts.push({ bufferTargets, cycles });
      return;
    }
    for (
      let size = 2;
      size <= remainingPositions && size + 1 <= remainingTargets;
      size += 1
    ) {
      addCycles(
        remainingTargets - size - 1,
        remainingPositions - size,
        [...cycles, size],
        bufferTargets,
      );
    }
  };
  for (
    let bufferTargets = 0;
    bufferTargets <= Math.min(targetCount, positionCount);
    bufferTargets += 1
  ) {
    addCycles(
      targetCount - bufferTargets,
      positionCount - bufferTargets,
      [],
      bufferTargets,
    );
  }
  return layouts;
}

function chooseTarget(
  position: TargetPosition,
  allowed: readonly string[],
  required: boolean,
  random: () => number,
): MnemonicTarget | undefined {
  const candidates = required
    ? position.targets.filter((target) => allowed.includes(target.letter))
    : position.targets;
  return shuffled(candidates, random)[0];
}

function createTargetSequence(
  positions: readonly TargetPosition[],
  layout: OrbitLayout,
  allowed: readonly string[],
  random: () => number,
): MnemonicTarget[] | undefined {
  const assignCycles = (
    cycleIndex: number,
    available: readonly TargetPosition[],
    offset: number,
  ): MnemonicTarget[] | undefined => {
    if (cycleIndex === layout.cycles.length) return [];
    const size = layout.cycles[cycleIndex];
    for (const breakPosition of shuffled(available, random)) {
      if (
        offset % 2 === 0 &&
        !allowed.includes(breakPosition.priorityTarget.letter)
      ) {
        continue;
      }
      const finalTarget = chooseTarget(
        breakPosition,
        allowed,
        (offset + size) % 2 === 0,
        random,
      );
      if (!finalTarget) continue;
      const afterBreak = available.filter(
        (position) => position.priority > breakPosition.priority,
      );
      const assignInternal = (
        index: number,
        pool: readonly TargetPosition[],
        targets: MnemonicTarget[],
      ): MnemonicTarget[] | undefined => {
        if (index === size - 1) {
          const rest = assignCycles(
            cycleIndex + 1,
            pool,
            offset + size + 1,
          );
          return rest
            ? [breakPosition.priorityTarget, ...targets, finalTarget, ...rest]
            : undefined;
        }
        const required = (offset + index + 1) % 2 === 0;
        for (const position of shuffled(pool, random)) {
          const target = chooseTarget(position, allowed, required, random);
          if (!target) continue;
          const result = assignInternal(
            index + 1,
            pool.filter((candidate) => candidate !== position),
            [...targets, target],
          );
          if (result) return result;
        }
        return undefined;
      };
      const result = assignInternal(0, afterBreak, []);
      if (result) return result;
    }
    return undefined;
  };

  const assignBuffer = (
    index: number,
    available: readonly TargetPosition[],
    targets: MnemonicTarget[],
  ): MnemonicTarget[] | undefined => {
    if (index === layout.bufferTargets) {
      const cycles = assignCycles(0, available, layout.bufferTargets);
      return cycles ? [...targets, ...cycles] : undefined;
    }
    for (const position of shuffled(available, random)) {
      const target = chooseTarget(position, allowed, index % 2 === 0, random);
      if (!target) continue;
      const result = assignBuffer(
        index + 1,
        available.filter((candidate) => candidate !== position),
        [...targets, target],
      );
      if (result) return result;
    }
    return undefined;
  };

  return assignBuffer(0, positions, []);
}

function createOrbitState(
  size: number,
  orientationBase: number,
  buffer: { position: number; stickerIndex: number },
  targets: readonly MnemonicTarget[],
): { pieces: number[]; orientation: number[] } {
  const pieces = Array.from({ length: size }, (_, index) => index);
  const orientation = Array<number>(size).fill(0);
  for (const target of [...targets].reverse()) {
    const bufferPiece = pieces[buffer.position];
    const bufferOrientation = orientation[buffer.position];
    const targetPiece = pieces[target.position];
    const targetOrientation = orientation[target.position];
    pieces[buffer.position] = targetPiece;
    orientation[buffer.position] = (
      target.stickerIndex + targetOrientation - buffer.stickerIndex + orientationBase
    ) % orientationBase;
    pieces[target.position] = bufferPiece;
    orientation[target.position] = (
      buffer.stickerIndex + bufferOrientation - target.stickerIndex + orientationBase
    ) % orientationBase;
  }
  return { pieces, orientation };
}

export function createMnemonicPracticeState(
  kpuzzle: KPuzzle,
  filter: BldScrambleFilter,
  settings: BldSettings,
  length: BldCodeLengthLimit,
  starts: BldMnemonicPracticeFilter,
  random: () => number = Math.random,
): KPattern {
  const orbits = [
    { name: "EDGES", buffer: settings.edgeBuffer,
      letters: settings.letters.edges as Readonly<Record<string, string>>,
      priority: EDGE_BREAK_PRIORITY, solved: filter === "edges-solved",
      allowed: starts.edges },
    { name: "CORNERS", buffer: settings.cornerBuffer,
      letters: settings.letters.corners as Readonly<Record<string, string>>,
      priority: CORNER_BREAK_PRIORITY, solved: filter === "corners-solved",
      allowed: starts.corners },
  ] as const;
  const maxima = orbits.map((orbit) => {
    if (orbit.solved) return 0;
    const positions = kpuzzle.defaultPattern().patternData[orbit.name].pieces.length - 1;
    return positions + Math.floor(positions / 2);
  });
  const counts: [number, number][] = [];
  for (let edges = 0; edges <= maxima[0]; edges += 1) {
    for (let corners = 0; corners <= maxima[1]; corners += 1) {
      if ((edges + corners) > 0 && edges % 2 === corners % 2 &&
        getBldTargetCodeLength(edges, corners) === length) {
        counts.push([edges, corners]);
      }
    }
  }
  for (const count of shuffled(counts, random)) {
    const data = structuredClone(
      kpuzzle.defaultPattern().patternData,
    ) as KPatternData;
    let possible = true;
    for (let orbitIndex = 0; orbitIndex < orbits.length; orbitIndex += 1) {
      const orbit = orbits[orbitIndex];
      if (count[orbitIndex] === 0) continue;
      const buffer = getBldStickerPosition(orbit.buffer);
      const targets = Object.entries(orbit.letters)
        .filter(([sticker]) => !areSameBldPiece(sticker, orbit.buffer))
        .map(([sticker, letter]) => ({
          ...getBldStickerPosition(sticker),
          letter,
        }));
      const positions = orbit.priority
        .filter((sticker) => !areSameBldPiece(sticker, orbit.buffer))
        .map((sticker, priority): TargetPosition => {
          const priorityTarget = {
            ...getBldStickerPosition(sticker),
            letter: orbit.letters[sticker],
          };
          return {
            position: priorityTarget.position,
            priority,
            priorityTarget,
            targets: targets.filter(
              (target) => target.position === priorityTarget.position,
            ),
          };
        });
      let sequence: MnemonicTarget[] | undefined;
      for (const layout of shuffled(
        enumerateOrbitLayouts(count[orbitIndex], positions.length),
        random,
      )) {
        sequence = createTargetSequence(
          positions,
          layout,
          orbit.allowed,
          random,
        );
        if (sequence) break;
      }
      if (!sequence) {
        possible = false;
        break;
      }
      data[orbit.name] = createOrbitState(
        data[orbit.name].pieces.length,
        orbit.buffer.length,
        buffer,
        sequence,
      );
    }
    if (!possible) continue;
    const state = new KPattern(kpuzzle, data);
    const code = encodeBldState(state, settings);
    if (
      matchesBldMnemonicStarts(code, starts) &&
      getBldCodeLength(code) === length
    ) {
      return state;
    }
  }
  throw new Error(
    `无法用所选首字母构造长度等于 ${length} 的 code，请调整长度、首字母或棱角筛选`,
  );
}
