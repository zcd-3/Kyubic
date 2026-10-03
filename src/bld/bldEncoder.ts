import { puzzles } from "cubing/puzzles";
import type { CubeState } from "../cube/cubeTypes";
import {
  CORNER_BUFFER_STICKERS,
  EDGE_BUFFER_STICKERS,
} from "./bldTypes";
import type {
  BldLetterScheme,
  BldSettings,
  BldSolveCode,
  CornerBufferSticker,
  EdgeBufferSticker,
} from "./bldTypes";

interface OrbitPatternData {
  pieces: readonly number[];
  orientation: readonly number[];
}

export interface BldTransitionCode {
  edgeTargets: string[];
  cornerTargets: string[];
}

const EDGE_NAMES = [
  "UF", "UR", "UB", "UL", "DF", "DR",
  "DB", "DL", "FR", "FL", "BR", "BL",
] as const;
const CORNER_NAMES = [
  "UFR", "URB", "UBL", "ULF",
  "DRF", "DFL", "DLB", "DBR",
] as const;

export const DEFAULT_EDGE_LETTERS: Readonly<
  Record<EdgeBufferSticker, string>
> = {
  UR: "G", RU: "H", UF: "A", FU: "B",
  UL: "C", LU: "D", UB: "E", BU: "F",
  DR: "O", RD: "P", DF: "I", FD: "J",
  DL: "K", LD: "L", DB: "M", BD: "N",
  FR: "Q", RF: "R", FL: "S", LF: "T",
  BL: "W", LB: "X", BR: "Y", RB: "Z",
};

export const DEFAULT_CORNER_LETTERS: Readonly<
  Record<CornerBufferSticker, string>
> = {
  UFR: "J", FRU: "L", RUF: "K",
  ULF: "A", LFU: "C", FUL: "B",
  UBL: "D", BLU: "F", LUB: "E",
  URB: "G", RBU: "I", BUR: "H",
  DRF: "X", RFD: "Z", FDR: "Y",
  DFL: "W", FLD: "N", LDF: "M",
  DLB: "O", LBD: "Q", BDL: "P",
  DBR: "R", BRD: "T", RDB: "S",
};

export const EDGE_BREAK_PRIORITY = [
  "UR", "UF", "UL", "UB", "DR", "DF",
  "DL", "DB", "FR", "FL", "BL", "BR",
] as const;
export const CORNER_BREAK_PRIORITY = [
  "UFR", "ULF", "UBL", "URB",
  "DRF", "DFL", "DLB", "DBR",
] as const;

function rotateName(name: string, amount: number): string {
  const normalized = ((amount % name.length) + name.length) % name.length;
  return name.slice(normalized) + name.slice(0, normalized);
}

function canonicalCornerName(sticker: string): string {
  const rotations = [
    sticker,
    rotateName(sticker, 1),
    rotateName(sticker, 2),
  ];
  return (
    rotations.find((candidate) =>
      (CORNER_NAMES as readonly string[]).includes(candidate),
    ) ?? sticker
  );
}

function stickerPosition(
  sticker: string,
  names: readonly string[],
): { position: number; stickerIndex: number } {
  const canonical =
    sticker.length === 3 ? canonicalCornerName(sticker) : (
      names.includes(sticker)
        ? sticker
        : rotateName(sticker, 1)
    );
  const position = names.indexOf(canonical);
  if (position < 0) {
    throw new Error(`未知盲拧编码位置：${sticker}`);
  }
  const stickerIndex = Array.from(
    { length: sticker.length },
    (_, index) => rotateName(canonical, index),
  ).indexOf(sticker);
  if (stickerIndex < 0) {
    throw new Error(`无效盲拧贴纸方向：${sticker}`);
  }
  return { position, stickerIndex };
}

export function getEdgeBufferPosition(buffer: EdgeBufferSticker): number {
  return stickerPosition(buffer, EDGE_NAMES).position;
}

export function getCornerBufferPosition(buffer: CornerBufferSticker): number {
  return stickerPosition(buffer, CORNER_NAMES).position;
}

export function getBldStickerPosition(sticker: string): {
  position: number;
  stickerIndex: number;
} {
  return stickerPosition(sticker, sticker.length === 2 ? EDGE_NAMES : CORNER_NAMES);
}

function orbitTargets(
  data: OrbitPatternData,
  names: readonly string[],
  buffer: string,
  priority: readonly string[],
): string[] {
  const stickerCount = names[0].length;
  const pieces = [...data.pieces];
  const orientations = [...data.orientation];
  const targets: string[] = [];
  const { position: bufferPosition, stickerIndex: bufferStickerIndex } =
    stickerPosition(buffer, names);
  const maxTargets = names.length * 3;

  function isSolved(position: number): boolean {
    return (
      pieces[position] === position &&
      orientations[position] === 0
    );
  }

  while (
    pieces.some(
      (_piece, position) =>
        position !== bufferPosition && !isSolved(position),
    )
  ) {
    if (targets.length >= maxTargets) {
      throw new Error("盲拧编码循环异常");
    }

    const targetPosition = pieces[bufferPosition];
    if (targetPosition !== bufferPosition) {
      const targetSticker = rotateName(
        names[targetPosition],
        bufferStickerIndex + orientations[bufferPosition],
      );
      targets.push(targetSticker);

      pieces[bufferPosition] = pieces[targetPosition];
      orientations[bufferPosition] =
        (
          orientations[targetPosition] +
          orientations[bufferPosition]
        ) % stickerCount;
      pieces[targetPosition] = targetPosition;
      orientations[targetPosition] = 0;
      continue;
    }

    const cycleBreak = priority.find((sticker) => {
      const { position } = stickerPosition(sticker, names);
      return position !== bufferPosition && !isSolved(position);
    });
    if (!cycleBreak) {
      throw new Error("无法选择盲拧换循环目标");
    }
    targets.push(cycleBreak);
    const {
      position: breakPosition,
      stickerIndex: breakStickerIndex,
    } = stickerPosition(cycleBreak, names);
    const bufferPiece = pieces[bufferPosition];
    const bufferOrientation = orientations[bufferPosition];
    const breakPiece = pieces[breakPosition];
    const breakOrientation = orientations[breakPosition];

    pieces[bufferPosition] = breakPiece;
    orientations[bufferPosition] =
      (
        breakStickerIndex +
        breakOrientation -
        bufferStickerIndex +
        stickerCount
      ) % stickerCount;
    pieces[breakPosition] = bufferPiece;
    orientations[breakPosition] =
      (
        bufferStickerIndex +
        bufferOrientation -
        breakStickerIndex +
        stickerCount
      ) % stickerCount;
  }
  return targets;
}

function hasSameOrbitData(
  before: OrbitPatternData,
  after: OrbitPatternData,
): boolean {
  return (
    before.pieces.every(
      (piece, position) => piece === after.pieces[position],
    ) &&
    before.orientation.every(
      (value, position) => value === after.orientation[position],
    )
  );
}

function transitionTargets(
  before: OrbitPatternData,
  after: OrbitPatternData,
  names: readonly string[],
  buffer: string,
  letters: Readonly<Record<string, string>>,
): string[] | null {
  const stickerCount = names[0].length;
  const { position: bufferPosition, stickerIndex: bufferStickerIndex } =
    stickerPosition(buffer, names);
  const targetStickers = names.flatMap((name) =>
    Array.from(
      { length: stickerCount },
      (_, index) => rotateName(name, index),
    ),
  ).filter(
    (sticker) =>
      stickerPosition(sticker, names).position !== bufferPosition,
  );

  function swapTarget(
    data: OrbitPatternData,
    targetSticker: string,
  ): OrbitPatternData {
    const pieces = [...data.pieces];
    const orientation = [...data.orientation];
    const {
      position: targetPosition,
      stickerIndex: targetStickerIndex,
    } = stickerPosition(targetSticker, names);
    const bufferPiece = pieces[bufferPosition];
    const bufferOrientation = orientation[bufferPosition];
    const targetPiece = pieces[targetPosition];
    const targetOrientation = orientation[targetPosition];
    pieces[bufferPosition] = targetPiece;
    orientation[bufferPosition] =
      (
        targetStickerIndex +
        targetOrientation -
        bufferStickerIndex +
        stickerCount
      ) % stickerCount;
    pieces[targetPosition] = bufferPiece;
    orientation[targetPosition] =
      (
        bufferStickerIndex +
        bufferOrientation -
        targetStickerIndex +
        stickerCount
      ) % stickerCount;
    return { pieces, orientation };
  }

  for (const firstSticker of targetStickers) {
    const afterFirst = swapTarget(before, firstSticker);
    for (const secondSticker of targetStickers) {
      if (!hasSameOrbitData(swapTarget(afterFirst, secondSticker), after)) {
        continue;
      }
      const firstTarget = letters[firstSticker];
      const secondTarget = letters[secondSticker];
      if (firstTarget && secondTarget) {
        return [firstTarget, secondTarget];
      }
    }
  }
  return null;
}

export function isDefaultBldLetterScheme(
  letters: BldLetterScheme,
): boolean {
  return (
    EDGE_BUFFER_STICKERS.every(
      (sticker) => letters.edges[sticker] === DEFAULT_EDGE_LETTERS[sticker],
    ) &&
    CORNER_BUFFER_STICKERS.every(
      (sticker) =>
        letters.corners[sticker] === DEFAULT_CORNER_LETTERS[sticker],
    )
  );
}

export function detectBldTransitionCode(
  before: CubeState,
  after: CubeState,
  settings: BldSettings,
): BldTransitionCode | null {
  const beforeEdges = before.patternData.EDGES as OrbitPatternData;
  const afterEdges = after.patternData.EDGES as OrbitPatternData;
  const beforeCorners = before.patternData.CORNERS as OrbitPatternData;
  const afterCorners = after.patternData.CORNERS as OrbitPatternData;
  const edgesUnchanged = hasSameOrbitData(beforeEdges, afterEdges);
  const cornersUnchanged = hasSameOrbitData(beforeCorners, afterCorners);

  if (cornersUnchanged && !edgesUnchanged) {
    const edgeTargets = transitionTargets(
      beforeEdges,
      afterEdges,
      EDGE_NAMES,
      settings.edgeBuffer,
      settings.letters.edges,
    );
    return edgeTargets ? { edgeTargets, cornerTargets: [] } : null;
  }
  if (edgesUnchanged && !cornersUnchanged) {
    const cornerTargets = transitionTargets(
      beforeCorners,
      afterCorners,
      CORNER_NAMES,
      settings.cornerBuffer,
      settings.letters.corners,
    );
    return cornerTargets ? { edgeTargets: [], cornerTargets } : null;
  }
  return null;
}

function formatPairs(code: readonly string[]): string {
  if (code.length === 0) {
    return "已复原";
  }
  const pairs: string[] = [];
  for (let index = 0; index < code.length; index += 2) {
    pairs.push(code.slice(index, index + 2).join(""));
  }
  return pairs.join(" ");
}

export function encodeBldState(
  state: CubeState,
  settings: BldSettings,
): BldSolveCode {
  const edgeTargets = orbitTargets(
    state.patternData.EDGES as OrbitPatternData,
    EDGE_NAMES,
    settings.edgeBuffer,
    EDGE_BREAK_PRIORITY,
  ) as EdgeBufferSticker[];
  const cornerTargets = orbitTargets(
    state.patternData.CORNERS as OrbitPatternData,
    CORNER_NAMES,
    settings.cornerBuffer,
    CORNER_BREAK_PRIORITY,
  ) as CornerBufferSticker[];
  const edges = edgeTargets.map((target) => {
    const letter = settings.letters.edges[target];
    if (!letter) {
      throw new Error(`彳亍编码表缺少位置：${target}`);
    }
    return letter;
  });
  const corners = cornerTargets.map((target) => {
    const letter = settings.letters.corners[target];
    if (!letter) {
      throw new Error(`彳亍编码表缺少位置：${target}`);
    }
    return letter;
  });
  return {
    version: 2,
    scheme: isDefaultBldLetterScheme(settings.letters)
      ? "chichu"
      : "custom",
    corners,
    edges,
    cornerTargets,
    edgeTargets,
    display: {
      corners: formatPairs(corners),
      edges: formatPairs(edges),
    },
  };
}

export async function encodeBldScramble(
  scramble: string,
  settings: BldSettings,
): Promise<BldSolveCode> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  return encodeBldState(
    kpuzzle.defaultPattern().applyAlg(scramble),
    settings,
  );
}

export type { CornerBufferSticker, EdgeBufferSticker };
