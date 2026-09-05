import {
  DEFAULT_CORNER_LETTERS,
  DEFAULT_EDGE_LETTERS,
} from "../bld/bldEncoder";
import {
  areSameBldPiece,
  CORNER_BUFFER_STICKERS,
  CUBE_COLORS,
  EDGE_BUFFER_STICKERS,
  type BldLetterScheme,
  type BldSettingsV3,
  type CornerBufferSticker,
  type CubeColor,
  type EdgeBufferSticker,
} from "../bld/bldTypes";
import {
  isValidFixedOrientation,
  validFrontColors,
} from "../orientation/fixedOrientation";
import type { CfopCrossColor } from "../types/records";
import type { BldFsrsParameters } from "../bld/bldMemory";

export const APP_SETTINGS_STORAGE_KEY = "cube-pulse.settings.v6";
export const LEGACY_APP_SETTINGS_STORAGE_KEYS = [
  "cube-pulse.settings.v5",
  "cube-pulse.settings.v4",
  "cube-pulse.settings.v3",
  "cube-pulse.settings.v2",
  "cube-pulse.settings.v1",
] as const;

export type BldRecommendedCodeCloseTime =
  | "scramble-complete"
  | "inspection-complete"
  | "never";

export interface BldCodeHoverSettings {
  mnemonicEnabled: boolean;
  formulaEnabled: boolean;
  showFamiliarity: boolean;
  showRating: boolean;
  showAlgorithm: boolean;
  showCommutator: boolean;
}

export interface AppSettingsV6 {
  version: 6;
  display: {
    bldRecommendedCodeCloseTime: BldRecommendedCodeCloseTime;
    manualScrambleButton: boolean;
    bldCodeHover: BldCodeHoverSettings;
  };
  methods: {
    cfop: {
      crossColors: CfopCrossColor[];
    };
    bld: BldSettingsV3;
  };
  learning: {
    fsrs: BldFsrsParameters;
    bldRecommendation: {
      formulaEnabled: boolean;
      mnemonicEnabled: boolean;
    };
  };
}

export const DEFAULT_BLD_SETTINGS: BldSettingsV3 = {
  version: 3,
  edgeBuffer: "UF",
  cornerBuffer: "UFR",
  edgeFloatingPosition: "UB",
  cornerFloatingPosition: "URB",
  orientation: {
    up: "white",
    front: "green",
  },
  letters: {
    edges: { ...DEFAULT_EDGE_LETTERS },
    corners: { ...DEFAULT_CORNER_LETTERS },
  },
};

export const DEFAULT_APP_SETTINGS: AppSettingsV6 = {
  version: 6,
  display: {
    bldRecommendedCodeCloseTime: "scramble-complete",
    manualScrambleButton: false,
    bldCodeHover: {
      mnemonicEnabled: false,
      formulaEnabled: false,
      showFamiliarity: true,
      showRating: true,
      showAlgorithm: true,
      showCommutator: true,
    },
  },
  methods: {
    cfop: {
      crossColors: ["white", "yellow"],
    },
    bld: structuredClone(DEFAULT_BLD_SETTINGS),
  },
  learning: {
    fsrs: {
      requestRetention: 0.9,
      maximumIntervalDays: 36500,
    },
    bldRecommendation: {
      formulaEnabled: false,
      mnemonicEnabled: false,
    },
  },
};

const COLOR_ORDER: readonly CfopCrossColor[] = ["white", "yellow"];

function isCubeColor(value: unknown): value is CubeColor {
  return (
    typeof value === "string" &&
    (CUBE_COLORS as readonly string[]).includes(value)
  );
}

function isEdgeBuffer(value: unknown): value is EdgeBufferSticker {
  return (
    typeof value === "string" &&
    (EDGE_BUFFER_STICKERS as readonly string[]).includes(value)
  );
}

function isCornerBuffer(value: unknown): value is CornerBufferSticker {
  return (
    typeof value === "string" &&
    (CORNER_BUFFER_STICKERS as readonly string[]).includes(value)
  );
}

function isBldRecommendedCodeCloseTime(
  value: unknown,
): value is BldRecommendedCodeCloseTime {
  return (
    value === "scramble-complete" ||
    value === "inspection-complete" ||
    value === "never"
  );
}

function normalizeBldCodeHover(value: unknown): BldCodeHoverSettings {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_APP_SETTINGS.display.bldCodeHover);
  }
  const candidate = value as Partial<BldCodeHoverSettings>;
  const formulaEnabled = candidate.formulaEnabled === true;
  const showFamiliarity = candidate.showFamiliarity !== false;
  let showAlgorithm = candidate.showAlgorithm !== false;
  let showCommutator = candidate.showCommutator !== false;
  if (formulaEnabled && !showAlgorithm && !showCommutator) {
    showAlgorithm = true;
    showCommutator = true;
  }
  return {
    mnemonicEnabled: candidate.mnemonicEnabled === true,
    formulaEnabled,
    showFamiliarity,
    showRating: typeof candidate.showRating === "boolean"
      ? candidate.showRating
      : showFamiliarity,
    showAlgorithm,
    showCommutator,
  };
}

function normalizeFsrsParameters(value: unknown): BldFsrsParameters {
  const candidate = value && typeof value === "object"
    ? value as Partial<BldFsrsParameters>
    : {};
  return {
    requestRetention:
      typeof candidate.requestRetention === "number" &&
        Number.isFinite(candidate.requestRetention) &&
        candidate.requestRetention >= 0.7 &&
        candidate.requestRetention <= 0.99
        ? candidate.requestRetention
        : DEFAULT_APP_SETTINGS.learning.fsrs.requestRetention,
    maximumIntervalDays:
      Number.isInteger(candidate.maximumIntervalDays) &&
        Number(candidate.maximumIntervalDays) >= 1 &&
        Number(candidate.maximumIntervalDays) <= 36500
        ? Number(candidate.maximumIntervalDays)
        : DEFAULT_APP_SETTINGS.learning.fsrs.maximumIntervalDays,
  };
}

export function getBldLetterColumnError<T extends string>(
  value: Partial<Record<T, unknown>>,
  stickers: readonly T[],
): string | null {
  const letters = stickers.map((sticker) => value[sticker]);
  if (letters.some((letter) =>
    typeof letter !== "string" || !/^[A-Z]$/.test(letter)
  )) {
    return "每个位置必须填写一个大写英文字母";
  }
  if (new Set(letters).size !== stickers.length) {
    return "同列字母不能重复";
  }
  return null;
}

export function getEditableBldStickers<T extends string>(
  stickers: readonly T[],
  buffer: string,
): T[] {
  return stickers.filter(
    (sticker) => !areSameBldPiece(sticker, buffer),
  );
}

function normalizeLetterColumn<T extends string>(
  value: unknown,
  stickers: readonly T[],
  editableStickers: readonly T[],
  fallback: Readonly<Record<T, string>>,
): Record<T, string> {
  if (
    !value ||
    typeof value !== "object" ||
    stickers.some(
      (sticker) =>
        !/^[A-Z]$/.test(
          String((value as Partial<Record<T, unknown>>)[sticker] ?? ""),
        ),
    ) ||
    getBldLetterColumnError(
      value as Partial<Record<T, unknown>>,
      editableStickers,
    )
  ) {
    return { ...fallback };
  }
  return Object.fromEntries(
    stickers.map((sticker) => [
      sticker,
      (value as Record<T, string>)[sticker],
    ]),
  ) as Record<T, string>;
}

export function normalizeCrossColors(value: unknown): CfopCrossColor[] {
  if (!Array.isArray(value)) {
    return [...DEFAULT_APP_SETTINGS.methods.cfop.crossColors];
  }
  const selected = new Set(
    value.filter(
      (item): item is CfopCrossColor =>
        item === "white" || item === "yellow",
    ),
  );
  const normalized = COLOR_ORDER.filter((color) => selected.has(color));
  return normalized.length > 0
    ? normalized
    : [...DEFAULT_APP_SETTINGS.methods.cfop.crossColors];
}

export function normalizeBldSettings(value: unknown): BldSettingsV3 {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_BLD_SETTINGS);
  }
  const candidate = value as {
    edgeBuffer?: unknown;
    cornerBuffer?: unknown;
    edgeFloatingPosition?: unknown;
    cornerFloatingPosition?: unknown;
    orientation?: { up?: unknown; front?: unknown };
    letters?: { edges?: unknown; corners?: unknown };
  };
  const up = isCubeColor(candidate.orientation?.up)
    ? candidate.orientation.up
    : DEFAULT_BLD_SETTINGS.orientation.up;
  const requestedFront = isCubeColor(candidate.orientation?.front)
    ? candidate.orientation.front
    : DEFAULT_BLD_SETTINGS.orientation.front;
  const front = isValidFixedOrientation({ up, front: requestedFront })
    ? requestedFront
    : validFrontColors(up)[0] ?? DEFAULT_BLD_SETTINGS.orientation.front;
  const edgeBuffer = isEdgeBuffer(candidate.edgeBuffer)
    ? candidate.edgeBuffer
    : DEFAULT_BLD_SETTINGS.edgeBuffer;
  const cornerBuffer = isCornerBuffer(candidate.cornerBuffer)
    ? candidate.cornerBuffer
    : DEFAULT_BLD_SETTINGS.cornerBuffer;
  const edgeFloatingPosition = isEdgeBuffer(candidate.edgeFloatingPosition)
    ? candidate.edgeFloatingPosition
    : DEFAULT_BLD_SETTINGS.edgeFloatingPosition;
  const cornerFloatingPosition = isCornerBuffer(candidate.cornerFloatingPosition)
    ? candidate.cornerFloatingPosition
    : DEFAULT_BLD_SETTINGS.cornerFloatingPosition;
  const letters: BldLetterScheme = {
    edges: normalizeLetterColumn(
      candidate.letters?.edges,
      EDGE_BUFFER_STICKERS,
      getEditableBldStickers(EDGE_BUFFER_STICKERS, edgeBuffer),
      DEFAULT_EDGE_LETTERS,
    ),
    corners: normalizeLetterColumn(
      candidate.letters?.corners,
      CORNER_BUFFER_STICKERS,
      getEditableBldStickers(CORNER_BUFFER_STICKERS, cornerBuffer),
      DEFAULT_CORNER_LETTERS,
    ),
  };
  return {
    version: 3,
    edgeBuffer,
    cornerBuffer,
    edgeFloatingPosition,
    cornerFloatingPosition,
    orientation: { up, front },
    letters,
  };
}

export function normalizeAppSettings(value: unknown): AppSettingsV6 {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  const candidate = value as {
    version?: unknown;
    display?: {
      bldRecommendedCodeCloseTime?: unknown;
      manualScrambleButton?: unknown;
      bldCodeHover?: {
        mnemonicEnabled?: unknown;
        formulaEnabled?: unknown;
        showFamiliarity?: unknown;
        showRating?: unknown;
        showAlgorithm?: unknown;
        showCommutator?: unknown;
      };
    };
    methods?: {
      cfop?: { crossColors?: unknown };
      bld?: unknown;
    };
    learning?: {
      fsrs?: unknown;
      bldRecommendation?: {
        formulaEnabled?: unknown;
        mnemonicEnabled?: unknown;
      };
    };
  };
  if (![1, 2, 3, 4, 5, 6].includes(candidate.version as number)) {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  return {
    version: 6,
    display: {
      bldRecommendedCodeCloseTime: isBldRecommendedCodeCloseTime(
        candidate.display?.bldRecommendedCodeCloseTime,
      )
        ? candidate.display.bldRecommendedCodeCloseTime
        : DEFAULT_APP_SETTINGS.display.bldRecommendedCodeCloseTime,
      manualScrambleButton:
        (candidate.version === 3 ||
          candidate.version === 4 ||
          candidate.version === 5 ||
          candidate.version === 6) &&
        candidate.display?.manualScrambleButton === true,
      bldCodeHover:
        candidate.version === 4 ||
        candidate.version === 5 ||
        candidate.version === 6
        ? normalizeBldCodeHover(candidate.display?.bldCodeHover)
        : structuredClone(DEFAULT_APP_SETTINGS.display.bldCodeHover),
    },
    methods: {
      cfop: {
        crossColors: normalizeCrossColors(
          candidate.methods?.cfop?.crossColors,
        ),
      },
      bld:
        candidate.version === 1
          ? structuredClone(DEFAULT_BLD_SETTINGS)
          : normalizeBldSettings(candidate.methods?.bld),
    },
    learning: {
      fsrs: candidate.version === 5 || candidate.version === 6
        ? normalizeFsrsParameters(candidate.learning?.fsrs)
        : structuredClone(DEFAULT_APP_SETTINGS.learning.fsrs),
      bldRecommendation: {
        formulaEnabled:
          (candidate.version === 5 || candidate.version === 6) &&
          candidate.learning?.bldRecommendation?.formulaEnabled === true,
        mnemonicEnabled:
          (candidate.version === 5 || candidate.version === 6) &&
          candidate.learning?.bldRecommendation?.mnemonicEnabled === true,
      },
    },
  };
}
