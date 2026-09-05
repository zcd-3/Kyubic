import {
  areSameBldPiece,
  CORNER_BUFFER_STICKERS,
  EDGE_BUFFER_STICKERS,
  type CornerBufferSticker,
  type EdgeBufferSticker,
  type BldSettings,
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
}

export interface MnemonicEntryV1 {
  version: 1;
  code: string;
  word: string;
}

export type MnemonicTone = 1 | 2 | 3 | 4;

export interface InitialPronunciation {
  pinyin: string;
  tone: MnemonicTone;
}

export interface MnemonicEntryV2 {
  version: 2;
  code: string;
  word: string;
  initialPronunciation?: InitialPronunciation;
}

export interface FormulaExportV1 {
  schema: "kyubic.bld-formulas";
  version: 1;
  items: FormulaEntryV1[];
}

export interface MnemonicExportV2 {
  schema: "kyubic.bld-mnemonics";
  version: 2;
  items: MnemonicEntryV2[];
}

export function formulaKey(
  entry: Pick<FormulaEntryV1, "type" | "buffer" | "hardCode">,
): string {
  return [entry.type, entry.buffer, ...entry.hardCode].join("|");
}

export function formulaDisplayCode(
  entry: FormulaEntryV1,
  settings: BldSettings,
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
        areSameBldPiece(target, candidate.buffer as string),
    ) ||
    typeof candidate.algorithm !== "string" ||
    candidate.algorithm.trim() === "" ||
    typeof candidate.commutator !== "string" ||
    candidate.commutator.trim() === ""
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
  } as FormulaEntryV1;
}

export function normalizeMnemonicCode(value: string): string {
  return value.replace(/\s/g, "").toUpperCase();
}

export function normalizeMnemonicEntry(
  value: unknown,
): MnemonicEntryV2 | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as {
    version?: unknown;
    code?: unknown;
    word?: unknown;
    initialPronunciation?: unknown;
  };
  const code = typeof candidate.code === "string"
    ? normalizeMnemonicCode(candidate.code)
    : "";
  const word = typeof candidate.word === "string"
    ? candidate.word.trim()
    : "";
  if (
    (candidate.version !== 1 && candidate.version !== 2) ||
    !/^[A-Z]{2}$/.test(code) ||
    !word
  ) {
    return null;
  }
  const base: MnemonicEntryV2 = {
    version: 2,
    code,
    word,
  };
  if (candidate.version === 1) {
    return base;
  }
  if (candidate.initialPronunciation === undefined) {
    return base;
  }
  const pronunciation = normalizeInitialPronunciation(
    candidate.initialPronunciation,
  );
  return pronunciation
    ? { ...base, initialPronunciation: pronunciation }
    : null;
}

export function normalizeInitialPronunciation(
  value: unknown,
): InitialPronunciation | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Partial<InitialPronunciation>;
  const pinyin = typeof candidate.pinyin === "string"
    ? candidate.pinyin.trim().toLowerCase()
    : "";
  if (
    !/^[a-z]+$/.test(pinyin) ||
    ![1, 2, 3, 4].includes(candidate.tone as number)
  ) {
    return null;
  }
  return { pinyin, tone: candidate.tone as MnemonicTone };
}

const TONE_MARKS: Readonly<Record<string, string>> = {
  a: "āáǎà",
  e: "ēéěè",
  i: "īíǐì",
  o: "ōóǒò",
  u: "ūúǔù",
  ü: "ǖǘǚǜ",
};

export function formatPinyin(
  pinyin: string,
  tone: MnemonicTone,
): string {
  const syllable = pinyin.toLowerCase().replaceAll("v", "ü");
  const markIndex = syllable.indexOf("a") >= 0
    ? syllable.indexOf("a")
    : syllable.indexOf("e") >= 0
      ? syllable.indexOf("e")
      : syllable.includes("ou")
        ? syllable.indexOf("o")
        : Math.max(...[...syllable].map(
            (letter, index) => TONE_MARKS[letter] ? index : -1,
          ));
  if (markIndex < 0) {
    return syllable;
  }
  const vowel = syllable[markIndex];
  return `${syllable.slice(0, markIndex)}${TONE_MARKS[vowel][tone - 1]}${syllable.slice(markIndex + 1)}`;
}
