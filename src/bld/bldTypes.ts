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

export type BldScrambleFilter =
  | "none"
  | "edges-solved"
  | "corners-solved";

export type BldRecordScrambleFilter =
  | BldScrambleFilter
  | "manual";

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
}

export interface BldScrambleGenerator {
  generate(
    filter: BldScrambleFilter,
    settings: BldSettingsV2,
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
