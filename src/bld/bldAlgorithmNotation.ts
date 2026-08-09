import { Alg } from "cubing/alg";
import { experimentalCountMoves } from "cubing/notation";
import { puzzles } from "cubing/puzzles";
import { encodeBldState } from "./bldEncoder";
import type {
  BldSettingsV2,
  CornerBufferSticker,
  EdgeBufferSticker,
} from "./bldTypes";
import type {
  FormulaEntryV1,
  FormulaType,
} from "./bldLibraryTypes";

const MAX_FORMULA_MOVES = 200;

function samePiece(left: string, right: string): boolean {
  return [...left].sort().join("") === [...right].sort().join("");
}

function parseAlg(value: string, label: string): Alg {
  try {
    return Alg.fromString(value.trim());
  } catch {
    throw new Error(`${label}格式无效`);
  }
}

function expandedMoves(alg: Alg, source: string): string[] {
  if (/\/\/|(^|\s)\.(?=\s|$)/.test(source)) {
    throw new Error("公式不能包含注释或暂停");
  }
  const moveCount = experimentalCountMoves(alg);
  if (!Number.isFinite(moveCount) || moveCount <= 0) {
    throw new Error("公式不能为空");
  }
  if (moveCount > MAX_FORMULA_MOVES) {
    throw new Error(`公式不能超过 ${MAX_FORMULA_MOVES} 步`);
  }
  return [...alg.expand().experimentalLeafMoves()].map((move) =>
    move.toString()
  );
}

function invertMoves(moves: readonly string[]): string[] {
  return [
    ...Alg.fromString(moves.join(" ")).invert().experimentalLeafMoves(),
  ].map((move) => move.toString());
}

function sameMoves(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return left.length === right.length &&
    left.every((move, index) => move === right[index]);
}

export function formulaToCommutator(
  moves: readonly string[],
): string | null {
  for (let setupLength = 0; setupLength <= Math.floor(moves.length / 2); setupLength += 1) {
    const setup = moves.slice(0, setupLength);
    const setupInverse = moves.slice(moves.length - setupLength);
    if (!sameMoves(setupInverse, invertMoves(setup))) {
      continue;
    }
    const body = moves.slice(setupLength, moves.length - setupLength);
    if (body.length < 4 || body.length % 2 !== 0) {
      continue;
    }
    const half = body.length / 2;
    for (let aLength = 1; aLength < half; aLength += 1) {
      const a = body.slice(0, aLength);
      const b = body.slice(aLength, half);
      if (
        !sameMoves(body.slice(half, half + a.length), invertMoves(a)) ||
        !sameMoves(body.slice(half + a.length), invertMoves(b))
      ) {
        continue;
      }
      const commutator = `[${a.join(" ")}, ${b.join(" ")}]`;
      return setup.length > 0
        ? `[${setup.join(" ")}: ${commutator}]`
        : commutator;
    }
  }
  return null;
}

export function codeToHardCode(
  type: FormulaType,
  rawCode: string,
  settings: BldSettingsV2,
): [EdgeBufferSticker, EdgeBufferSticker] |
  [CornerBufferSticker, CornerBufferSticker] {
  const code = rawCode.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    throw new Error("编码必须是两个大写英文字母");
  }
  const buffer = type === "edge"
    ? settings.edgeBuffer
    : settings.cornerBuffer;
  const letters = type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  const byLetter = new Map(
    Object.entries(letters).filter(
      ([sticker]) => !samePiece(sticker, buffer),
    ).map(([sticker, letter]) => [letter, sticker]),
  );
  const hardCode = [...code].map((letter) => byLetter.get(letter));
  if (hardCode.some((target) => !target)) {
    throw new Error("编码无法按当前字母表还原为目标位置");
  }
  return hardCode as [EdgeBufferSticker, EdgeBufferSticker] |
    [CornerBufferSticker, CornerBufferSticker];
}

async function normalizeAlgorithms(
  algorithmText: string,
  commutatorText: string,
): Promise<{ algorithm: string; commutator: string; alg: Alg }> {
  const hasAlgorithm = algorithmText.trim() !== "";
  const hasCommutator = commutatorText.trim() !== "";
  if (!hasAlgorithm && !hasCommutator) {
    throw new Error("公式和交换子至少填写一个");
  }

  let algorithmMoves: string[] | null = null;
  let commutatorMoves: string[] | null = null;
  let commutator = "";
  if (hasAlgorithm) {
    const parsed = parseAlg(algorithmText, "公式");
    algorithmMoves = expandedMoves(parsed, algorithmText);
  }
  if (hasCommutator) {
    const parsed = parseAlg(commutatorText, "交换子");
    if (!/\[[\s\S]*,/.test(parsed.toString())) {
      throw new Error("交换子必须包含 [A, B] 结构");
    }
    commutatorMoves = expandedMoves(parsed, commutatorText);
    commutator = parsed.toString();
  }
  if (!algorithmMoves) {
    algorithmMoves = commutatorMoves!;
  }
  if (!commutatorMoves) {
    commutator = formulaToCommutator(algorithmMoves) ?? "";
    if (!commutator) {
      throw new Error("无法从公式识别受支持的交换子");
    }
    commutatorMoves = algorithmMoves;
  }

  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const solved = kpuzzle.defaultPattern();
  const algorithm = algorithmMoves.join(" ");
  const algorithmAlg = Alg.fromString(algorithm);
  if (
    !solved.applyAlg(algorithmAlg).isIdentical(
      solved.applyAlg(Alg.fromString(commutatorMoves.join(" "))),
    )
  ) {
    throw new Error("公式与交换子不等价");
  }
  return { algorithm, commutator, alg: algorithmAlg };
}

async function validateTargets(
  entry: FormulaEntryV1,
  alg: Alg,
  settings: BldSettingsV2,
): Promise<void> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const solved = kpuzzle.defaultPattern();
  const inverseState = solved.applyAlg(alg.invert());
  const centers = inverseState.patternData.CENTERS;
  if (
    centers.pieces.some((piece, index) => piece !== index) ||
    centers.orientation.some((orientation) => orientation !== 0)
  ) {
    throw new Error("公式不能改变魔方整体朝向");
  }
  const code = encodeBldState(inverseState, settings);
  const actual = entry.type === "edge"
    ? code.edgeTargets
    : code.cornerTargets;
  const other = entry.type === "edge"
    ? code.cornerTargets
    : code.edgeTargets;
  if (
    other.length !== 0 ||
    !sameMoves(actual, entry.hardCode)
  ) {
    throw new Error("公式与所选编码不匹配");
  }
}

export async function createFormulaEntry({
  type,
  code,
  algorithm,
  commutator,
  settings,
  memoryLevel = 0,
}: {
  type: FormulaType;
  code: string;
  algorithm: string;
  commutator: string;
  settings: BldSettingsV2;
  memoryLevel?: number;
}): Promise<FormulaEntryV1> {
  const hardCode = codeToHardCode(type, code, settings);
  const normalized = await normalizeAlgorithms(algorithm, commutator);
  const entry: FormulaEntryV1 = {
    version: 1,
    type,
    buffer: type === "edge" ? settings.edgeBuffer : settings.cornerBuffer,
    hardCode,
    algorithm: normalized.algorithm,
    commutator: normalized.commutator,
    memoryLevel,
  };
  await validateTargets(entry, normalized.alg, settings);
  return entry;
}

export async function validateImportedFormula(
  entry: FormulaEntryV1,
  settings: BldSettingsV2,
): Promise<FormulaEntryV1> {
  const importedSettings = structuredClone(settings);
  if (entry.type === "edge") {
    importedSettings.edgeBuffer = entry.buffer as EdgeBufferSticker;
  } else {
    importedSettings.cornerBuffer = entry.buffer as CornerBufferSticker;
  }
  const normalized = await normalizeAlgorithms(
    entry.algorithm,
    entry.commutator,
  );
  const result = {
    ...structuredClone(entry),
    algorithm: normalized.algorithm,
    commutator: normalized.commutator,
  };
  await validateTargets(result, normalized.alg, importedSettings);
  return result;
}
