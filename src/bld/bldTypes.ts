export type CubeColor =
  | "white"
  | "yellow"
  | "green"
  | "blue"
  | "red"
  | "orange";

export type EdgeBufferSticker =
  | "UF" | "FU"
  | "UR" | "RU"
  | "UB" | "BU"
  | "UL" | "LU"
  | "DF" | "FD"
  | "DR" | "RD"
  | "DB" | "BD"
  | "DL" | "LD"
  | "FR" | "RF"
  | "FL" | "LF"
  | "BR" | "RB"
  | "BL" | "LB";

export type CornerBufferSticker =
  | "UFR" | "FRU" | "RUF"
  | "URB" | "RBU" | "BUR"
  | "UBL" | "BLU" | "LUB"
  | "ULF" | "LFU" | "FUL"
  | "DRF" | "RFD" | "FDR"
  | "DFL" | "FLD" | "LDF"
  | "DLB" | "LBD" | "BDL"
  | "DBR" | "BRD" | "RDB";

export interface FixedOrientation {
  up: CubeColor;
  front: CubeColor;
}

export interface BldLetterScheme {
  edges: Record<EdgeBufferSticker, string>;
  corners: Record<CornerBufferSticker, string>;
}

export interface BldSettingsV2 {
  version: 2;
  edgeBuffer: EdgeBufferSticker;
  cornerBuffer: CornerBufferSticker;
  orientation: FixedOrientation;
  letters: BldLetterScheme;
}

export interface BldSettingsV3 extends Omit<BldSettingsV2, "version"> {
  version: 3;
  edgeFloatingPosition: EdgeBufferSticker;
  cornerFloatingPosition: CornerBufferSticker;
}

export type BldSettings = BldSettingsV2 | BldSettingsV3;

export type BldScrambleFilter =
  | "none"
  | "edges-solved"
  | "corners-solved";

export type BldRecommendationMode = "random" | "adaptive";

export interface BldMnemonicPracticeFilter {
  edges: string[];
  corners: string[];
}

export type BldRecordScrambleFilter =
  | BldScrambleFilter
  | "manual";

export const BLD_CODE_LENGTH_LIMITS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
] as const;
export type BldCodeLengthLimit = (typeof BLD_CODE_LENGTH_LIMITS)[number];

export interface BldSolveCode {
  version: 2;
  scheme: "chichu" | "custom";
  cornerTargets: CornerBufferSticker[];
  edgeTargets: EdgeBufferSticker[];
  corners: string[];
  edges: string[];
  display: {
    corners: string;
    edges: string;
  };
}

export interface GeneratedBldScramble {
  scramble: string;
  filter: BldScrambleFilter;
  code: BldSolveCode;
  attemptCount: number;
  trainingCards: import("./bldTrainingCards").BldTrainingCard[];
}

export interface BldScrambleGenerator {
  generate(
    filter: BldScrambleFilter,
    settings: BldSettingsV3,
    options?: {
      codeLengthLimit: BldCodeLengthLimit;
      mnemonicPractice?: BldMnemonicPracticeFilter;
      recommendation: import("./bldRecommendation").BldRecommendationSnapshot | null;
    },
  ): Promise<GeneratedBldScramble>;
  destroy?(): void;
}

export const CUBE_COLORS: readonly CubeColor[] = [
  "white",
  "yellow",
  "green",
  "blue",
  "red",
  "orange",
];

export const EDGE_BUFFER_STICKERS: readonly EdgeBufferSticker[] = [
  "UF", "FU", "UR", "RU", "UB", "BU", "UL", "LU",
  "DF", "FD", "DR", "RD", "DB", "BD", "DL", "LD",
  "FR", "RF", "FL", "LF", "BR", "RB", "BL", "LB",
];

export const CORNER_BUFFER_STICKERS: readonly CornerBufferSticker[] = [
  "UFR", "FRU", "RUF",
  "URB", "RBU", "BUR",
  "UBL", "BLU", "LUB",
  "ULF", "LFU", "FUL",
  "DRF", "RFD", "FDR",
  "DFL", "FLD", "LDF",
  "DLB", "LBD", "BDL",
  "DBR", "BRD", "RDB",
];

export const BLD_FILTER_LABELS: Record<BldScrambleFilter, string> = {
  none: "不筛选",
  "edges-solved": "棱块全复原（只练角）",
  "corners-solved": "角块全复原（只练棱）",
};

export const BLD_CODE_LENGTH_LABELS = Object.fromEntries(
  BLD_CODE_LENGTH_LIMITS.map((limit) => [
    limit,
    limit === 13 ? "13（不限制）" : String(limit),
  ]),
) as Record<BldCodeLengthLimit, string>;

export const BLD_EXACT_CODE_LENGTH_MAXIMUM: Record<
  BldScrambleFilter,
  BldCodeLengthLimit
> = {
  none: 13,
  "edges-solved": 5,
  "corners-solved": 8,
};

export function isRestrictedBldCodeLength(
  limit: BldCodeLengthLimit,
): boolean {
  return limit < 13;
}

export function areSameBldPiece(left: string, right: string): boolean {
  return [...left].sort().join("") === [...right].sort().join("");
}

export function getBldTargetCodeLength(
  edgeTargetCount: number,
  cornerTargetCount: number,
): number {
  return Math.ceil((edgeTargetCount + cornerTargetCount) / 2);
}

export function getBldCodeLength(code: BldSolveCode): number {
  return getBldTargetCodeLength(
    code.edgeTargets.length,
    code.cornerTargets.length,
  );
}
