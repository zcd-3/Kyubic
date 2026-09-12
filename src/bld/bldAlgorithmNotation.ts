import { Alg } from "cubing/alg";
import { experimentalCountMoves } from "cubing/notation";
import { puzzles } from "cubing/puzzles";
import { encodeBldState } from "./bldEncoder";
import type {
  BldSettings,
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

function parseCommutator(value: string): Alg {
  const trimmed = value.trim();
  return parseAlg(trimmed.startsWith("[") ? trimmed : `[${trimmed}]`, "交换子");
}

function formatCommutator(setup: readonly string[], a: readonly string[], b: readonly string[]): string {
  const commutator = `[${a.join(" ")},${b.join(" ")}]`;
  return setup.length > 0 ? `${setup.join(" ")}:${commutator}` : commutator;
}

function formatParsedCommutator(value: string): string {
  const compact = value.replace(/,\s+/g, ",").replace(/:\s+/g, ":");
  return /^\[[^,]+:\[/.test(compact) ? compact.slice(1, -1) : compact;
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

function sameCornerTwistPiece(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === 2 &&
    right.length === 2 &&
    samePiece(left[0], left[1]) &&
    samePiece(left[0], right[0]) &&
    samePiece(right[0], right[1])
  );
}

const OUTER_FACE_AXIS = {
  U: "UD",
  D: "UD",
  F: "FB",
  B: "FB",
  R: "RL",
  L: "RL",
} as const;

function outerFaceNormalForm(moves: readonly string[]): string {
  const result: string[] = [];
  let axis = "";
  let turns = new Map<string, number>();
  const flush = () => {
    for (const face of axis) {
      const amount = turns.get(face) ?? 0;
      if (amount !== 0) {
        result.push(`${face}${amount === 2 ? "2" : amount === 3 ? "'" : ""}`);
      }
    }
    axis = "";
    turns = new Map();
  };

  for (const move of moves) {
    const match = /^([UDFBRL])(2'?|')?$/.exec(move);
    const moveAxis = match
      ? OUTER_FACE_AXIS[match[1] as keyof typeof OUTER_FACE_AXIS]
      : "";
    if (!match || (axis && axis !== moveAxis)) {
      flush();
    }
    if (!match) {
      result.push(move);
      continue;
    }
    axis = moveAxis;
    const amount = match[2]?.startsWith("2") ? 2 : match[2] === "'" ? 3 : 1;
    turns.set(match[1], ((turns.get(match[1]) ?? 0) + amount) % 4);
  }
  flush();
  return result.join(" ");
}

function equivalentOuterFaceMoves(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return outerFaceNormalForm(left) === outerFaceNormalForm(right);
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
      return formatCommutator(setup, a, b);
    }
  }
  for (let prefixLength = Math.ceil(moves.length / 2); prefixLength < moves.length; prefixLength += 1) {
    for (let setupLength = prefixLength - 2; setupLength >= 0; setupLength -= 1) {
      const setup = moves.slice(0, setupLength);
      for (let aEnd = setupLength + 1; aEnd < prefixLength; aEnd += 1) {
        const a = moves.slice(setupLength, aEnd);
        const b = moves.slice(aEnd, prefixLength);
        const expanded = [
          ...setup,
          ...a,
          ...b,
          ...invertMoves(a),
          ...invertMoves(b),
          ...invertMoves(setup),
        ];
        if (!equivalentOuterFaceMoves(expanded, moves)) {
          continue;
        }
        return formatCommutator(setup, a, b);
      }
    }
  }
  return null;
}

export function formulaTextToCommutator(value: string): string | null {
  try {
    const parsed = parseAlg(value, "公式");
    return formulaToCommutator(expandedMoves(parsed, value));
  } catch {
    return null;
  }
}

export function codeToHardCode(
  type: FormulaType,
  rawCode: string,
  settings: BldSettings,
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
    const parsed = parseCommutator(commutatorText);
    if (!/\[[\s\S]*,/.test(parsed.toString())) {
      throw new Error("交换子必须包含 [A, B] 结构");
    }
    commutatorMoves = expandedMoves(parsed, commutatorText);
    commutator = formatParsedCommutator(parsed.toString());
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
  commutator = formulaToCommutator(algorithmMoves) ?? commutator;
  return { algorithm, commutator, alg: algorithmAlg };
}

async function validateTargets(
  entry: FormulaEntryV1,
  alg: Alg,
  settings: BldSettings,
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
    !sameMoves(actual, entry.hardCode) &&
      !(entry.type === "corner" &&
        sameCornerTwistPiece(actual, entry.hardCode))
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
}: {
  type: FormulaType;
  code: string;
  algorithm: string;
  commutator: string;
  settings: BldSettings;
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
  };
  await validateTargets(entry, normalized.alg, settings);
  return entry;
}

export async function validateImportedFormula(
  entry: FormulaEntryV1,
  settings: BldSettings,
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
