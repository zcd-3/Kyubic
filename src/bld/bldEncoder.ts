import { puzzles } from "cubing/puzzles";
import type { CubeState } from "../cube/cubeTypes";
import type {
  BldSettingsV1,
  BldSolveCode,
  CornerBufferSticker,
  EdgeBufferSticker,
} from "./bldTypes";

interface OrbitPatternData {
  pieces: readonly number[];
  orientation: readonly number[];
}

const EDGE_NAMES = [
  "UF", "UR", "UB", "UL", "DF", "DR",
  "DB", "DL", "FR", "FL", "BR", "BL",
] as const;
const CORNER_NAMES = [
  "UFR", "URB", "UBL", "ULF",
  "DRF", "DFL", "DLB", "DBR",
] as const;

const EDGE_LETTERS: Readonly<Record<string, string>> = {
  UR: "G", RU: "H", UF: "A", FU: "B",
  UL: "C", LU: "D", UB: "E", BU: "F",
  DR: "O", RD: "P", DF: "I", FD: "J",
  DL: "K", LD: "L", DB: "M", BD: "N",
  FR: "Q", RF: "R", FL: "S", LF: "T",
  BL: "W", LB: "X", BR: "Y", RB: "Z",
};

const CORNER_LETTERS: Readonly<Record<string, string>> = {
  UFR: "J", FRU: "L", RUF: "K",
  ULF: "A", LFU: "C", FUL: "B",
  UBL: "D", BLU: "F", LUB: "E",
  URB: "G", RBU: "I", BUR: "H",
  DRF: "X", RFD: "Z", FDR: "Y",
  DFL: "W", FLD: "N", LDF: "M",
  DLB: "O", LBD: "Q", BDL: "P",
  DBR: "R", BRD: "T", RDB: "S",
};

const EDGE_BREAK_PRIORITY = [
  "UR", "UF", "UL", "UB", "DR", "DF",
  "DL", "DB", "FR", "FL", "BL", "BR",
] as const;
const CORNER_BREAK_PRIORITY = [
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

function orbitCode(
  data: OrbitPatternData,
  names: readonly string[],
  buffer: string,
  letters: Readonly<Record<string, string>>,
  priority: readonly string[],
): string[] {
  const stickerCount = names[0].length;
  const pieces = [...data.pieces];
  const orientations = [...data.orientation];
  const code: string[] = [];
  const { position: bufferPosition, stickerIndex: bufferStickerIndex } =
    stickerPosition(buffer, names);
  const maxTargets = names.length * 3;

  function isSolved(position: number): boolean {
    return (
      pieces[position] === position &&
      orientations[position] === 0
    );
  }

  function pushSticker(sticker: string): void {
    const letter = letters[sticker];
    if (!letter) {
      throw new Error(`彳亍编码表缺少位置：${sticker}`);
    }
    code.push(letter);
  }

  while (
    pieces.some(
      (_piece, position) =>
        position !== bufferPosition && !isSolved(position),
    )
  ) {
    if (code.length >= maxTargets) {
      throw new Error("盲拧编码循环异常");
    }

    const targetPosition = pieces[bufferPosition];
    if (targetPosition !== bufferPosition) {
      const targetSticker = rotateName(
        names[targetPosition],
        bufferStickerIndex + orientations[bufferPosition],
      );
      pushSticker(targetSticker);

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
    pushSticker(cycleBreak);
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
  return code;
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
  settings: BldSettingsV1,
): BldSolveCode {
  const edges = orbitCode(
    state.patternData.EDGES as OrbitPatternData,
    EDGE_NAMES,
    settings.edgeBuffer,
    EDGE_LETTERS,
    EDGE_BREAK_PRIORITY,
  );
  const corners = orbitCode(
    state.patternData.CORNERS as OrbitPatternData,
    CORNER_NAMES,
    settings.cornerBuffer,
    CORNER_LETTERS,
    CORNER_BREAK_PRIORITY,
  );
  return {
    version: 1,
    scheme: settings.codeScheme,
    corners,
    edges,
    display: {
      corners: formatPairs(corners),
      edges: formatPairs(edges),
    },
  };
}

export async function encodeBldScramble(
  scramble: string,
  settings: BldSettingsV1,
): Promise<BldSolveCode> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  return encodeBldState(
    kpuzzle.defaultPattern().applyAlg(scramble),
    settings,
  );
}

export type { CornerBufferSticker, EdgeBufferSticker };
