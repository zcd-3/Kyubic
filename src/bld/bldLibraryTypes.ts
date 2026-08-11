import {
  CORNER_BUFFER_STICKERS,
  EDGE_BUFFER_STICKERS,
  type CornerBufferSticker,
  type EdgeBufferSticker,
  type BldSettingsV2,
} from "./bldTypes";

export type FormulaType = "edge" | "corner";

export interface FormulaEntryV1 {
  version: 1;
  type: FormulaType;
  buffer: EdgeBufferSticker | CornerBufferSticker;
  hardCode: [
    EdgeBufferSticker | CornerBufferSticker,
    EdgeBufferSticker | CornerBufferSticker,
  ];
  algorithm: string;
  commutator: string;
  memoryLevel: number;
}

export interface MnemonicEntryV1 {
  version: 1;
  code: string;
  word: string;
  memoryLevel: number;
}

export interface FormulaExportV1 {
  schema: "kyubic.bld-formulas";
  version: 1;
  items: FormulaEntryV1[];
}

export interface MnemonicExportV1 {
  schema: "kyubic.bld-mnemonics";
  version: 1;
  items: MnemonicEntryV1[];
}

function samePiece(left: string, right: string): boolean {
  return [...left].sort().join("") === [...right].sort().join("");
}

function isMemoryLevel(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

export function formulaKey(
  entry: Pick<FormulaEntryV1, "type" | "buffer" | "hardCode">,
): string {
  return [entry.type, entry.buffer, ...entry.hardCode].join("|");
}

export function formulaDisplayCode(
  entry: FormulaEntryV1,
  settings: BldSettingsV2,
): string | null {
  const currentBuffer = entry.type === "edge"
    ? settings.edgeBuffer
    : settings.cornerBuffer;
  if (entry.buffer !== currentBuffer) {
    return null;
  }
  const letters = entry.type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  const code = entry.hardCode.map(
    (target) => (letters as Readonly<Record<string, string>>)[target],
  );
  return code.every(Boolean) ? code.join("") : null;
}

export function normalizeFormulaEntry(
  value: unknown,
): FormulaEntryV1 | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<FormulaEntryV1>;
  const stickers = candidate.type === "edge"
    ? EDGE_BUFFER_STICKERS
    : candidate.type === "corner"
      ? CORNER_BUFFER_STICKERS
      : null;
  if (
    candidate.version !== 1 ||
    !stickers ||
    typeof candidate.buffer !== "string" ||
    !(stickers as readonly string[]).includes(candidate.buffer) ||
    !Array.isArray(candidate.hardCode) ||
    candidate.hardCode.length !== 2 ||
    candidate.hardCode.some(
      (target) =>
        typeof target !== "string" ||
        !(stickers as readonly string[]).includes(target) ||
        samePiece(target, candidate.buffer as string),
    ) ||
    typeof candidate.algorithm !== "string" ||
    candidate.algorithm.trim() === "" ||
    typeof candidate.commutator !== "string" ||
    candidate.commutator.trim() === "" ||
    !isMemoryLevel(candidate.memoryLevel)
  ) {
    return null;
  }
  return {
    version: 1,
    type: candidate.type,
    buffer: candidate.buffer,
    hardCode: [candidate.hardCode[0], candidate.hardCode[1]],
    algorithm: candidate.algorithm.trim(),
    commutator: candidate.commutator.trim(),
    memoryLevel: candidate.memoryLevel,
  } as FormulaEntryV1;
}

export function normalizeMnemonicCode(value: string): string {
  return value.replace(/\s/g, "").toUpperCase();
}

export function normalizeMnemonicEntry(
  value: unknown,
): MnemonicEntryV1 | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<MnemonicEntryV1>;
  const code = typeof candidate.code === "string"
    ? normalizeMnemonicCode(candidate.code)
    : "";
  const word = typeof candidate.word === "string"
    ? candidate.word.trim()
    : "";
  if (
    candidate.version !== 1 ||
    !/^[A-Z]{2}$/.test(code) ||
    !word ||
    !isMemoryLevel(candidate.memoryLevel)
  ) {
    return null;
  }
  return {
    version: 1,
    code,
    word,
    memoryLevel: candidate.memoryLevel,
  };
}
