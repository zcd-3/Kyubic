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
import { KEYBOARD_MOVE_KEYS } from "../input/keyboardMoveInput";
import type { CfopCrossColor } from "../types/records";

export const APP_SETTINGS_STORAGE_KEY = "cube-pulse.settings.v8";
export const LEGACY_APP_SETTINGS_STORAGE_KEYS = [
  "cube-pulse.settings.v7",
  "cube-pulse.settings.v6",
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
  showAlgorithm: boolean;
  showCommutator: boolean;
}

export interface AppSettingsV8 {
  version: 8;
  manualTimer: {
    enabled: boolean;
    key: string;
  };
  display: {
    bldRecommendedCodeCloseTime: BldRecommendedCodeCloseTime;
    manualScrambleButton: boolean;
    gyroFollowEnabled: boolean;
    bldCodeHover: BldCodeHoverSettings;
  };
  methods: {
    cfop: {
      crossColors: CfopCrossColor[];
    };
    bld: BldSettingsV3;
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

export const DEFAULT_APP_SETTINGS: AppSettingsV8 = {
  version: 8,
  manualTimer: { enabled: false, key: "Space" },
  display: {
    bldRecommendedCodeCloseTime: "scramble-complete",
    manualScrambleButton: false,
    gyroFollowEnabled: true,
    bldCodeHover: {
      mnemonicEnabled: false,
      formulaEnabled: false,
      showFamiliarity: true,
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
};

export const MANUAL_TIMER_KEYS = [
  "Space",
  "Enter",
  ...Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789").filter(
    (key) => !KEYBOARD_MOVE_KEYS.has(key),
  ),
];

export function formatManualTimerKey(key: string): string {
  return key === "Space" ? "空格键" : key;
}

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
    showAlgorithm,
    showCommutator,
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

export function normalizeAppSettings(value: unknown): AppSettingsV8 {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  const candidate = value as {
    version?: unknown;
    manualTimer?: { enabled?: unknown; key?: unknown };
    display?: {
      bldRecommendedCodeCloseTime?: unknown;
      manualScrambleButton?: unknown;
      gyroFollowEnabled?: unknown;
      bldCodeHover?: {
        mnemonicEnabled?: unknown;
        formulaEnabled?: unknown;
        showFamiliarity?: unknown;
        showAlgorithm?: unknown;
        showCommutator?: unknown;
      };
    };
    methods?: {
      cfop?: { crossColors?: unknown };
      bld?: unknown;
    };
  };
  if (![1, 2, 3, 4, 5, 6, 7, 8].includes(candidate.version as number)) {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  const timerKey = candidate.manualTimer?.key;
  return {
    version: 8,
    manualTimer: {
      enabled: candidate.manualTimer?.enabled === true,
      key: typeof timerKey === "string" && MANUAL_TIMER_KEYS.includes(timerKey)
        ? timerKey
        : DEFAULT_APP_SETTINGS.manualTimer.key,
    },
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
          candidate.version === 6 ||
          candidate.version === 7 ||
          candidate.version === 8) &&
        candidate.display?.manualScrambleButton === true,
      gyroFollowEnabled:
        typeof candidate.display?.gyroFollowEnabled === "boolean"
        ? candidate.display.gyroFollowEnabled
        : DEFAULT_APP_SETTINGS.display.gyroFollowEnabled,
      bldCodeHover:
        candidate.version === 4 ||
        candidate.version === 5 ||
        candidate.version === 6 ||
        candidate.version === 7 ||
        candidate.version === 8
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
  };
}
