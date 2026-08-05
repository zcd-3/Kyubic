import {
  CORNER_BUFFER_STICKERS,
  CUBE_COLORS,
  EDGE_BUFFER_STICKERS,
  type BldSettingsV1,
  type CornerBufferSticker,
  type CubeColor,
  type EdgeBufferSticker,
} from "../bld/bldTypes";
import {
  isValidFixedOrientation,
  validFrontColors,
} from "../orientation/fixedOrientation";
import type { CfopCrossColor } from "../types/records";

export const APP_SETTINGS_STORAGE_KEY = "cube-pulse.settings.v2";
export const LEGACY_APP_SETTINGS_STORAGE_KEY = "cube-pulse.settings.v1";

export type BldRecommendedCodeCloseTime =
  | "scramble-complete"
  | "inspection-complete"
  | "never";

export interface AppSettingsV1 {
  version: 1;
  ai: {
    enabled: boolean;
  };
  methods: {
    cfop: {
      crossColors: CfopCrossColor[];
    };
  };
}

export interface AppSettingsV2 {
  version: 2;
  ai: {
    enabled: boolean;
  };
  display: {
    bldRecommendedCodeCloseTime: BldRecommendedCodeCloseTime;
  };
  methods: {
    cfop: {
      crossColors: CfopCrossColor[];
    };
    bld: BldSettingsV1;
  };
}

export const DEFAULT_BLD_SETTINGS: BldSettingsV1 = {
  version: 1,
  codeScheme: "chichu",
  edgeBuffer: "UF",
  cornerBuffer: "UFR",
  orientation: {
    up: "white",
    front: "green",
  },
};

export const DEFAULT_APP_SETTINGS: AppSettingsV2 = {
  version: 2,
  ai: {
    enabled: false,
  },
  display: {
    bldRecommendedCodeCloseTime: "scramble-complete",
  },
  methods: {
    cfop: {
      crossColors: ["white", "yellow"],
    },
    bld: structuredClone(DEFAULT_BLD_SETTINGS),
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

export function normalizeCrossColors(
  value: unknown,
): CfopCrossColor[] {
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

export function normalizeBldSettings(value: unknown): BldSettingsV1 {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_BLD_SETTINGS);
  }
  const candidate = value as {
    version?: unknown;
    codeScheme?: unknown;
    edgeBuffer?: unknown;
    cornerBuffer?: unknown;
    orientation?: {
      up?: unknown;
      front?: unknown;
    };
  };
  const up = isCubeColor(candidate.orientation?.up)
    ? candidate.orientation.up
    : DEFAULT_BLD_SETTINGS.orientation.up;
  const requestedFront = isCubeColor(candidate.orientation?.front)
    ? candidate.orientation.front
    : DEFAULT_BLD_SETTINGS.orientation.front;
  const front = isValidFixedOrientation({ up, front: requestedFront })
    ? requestedFront
    : (
        validFrontColors(up)[0] ??
        DEFAULT_BLD_SETTINGS.orientation.front
      );
  return {
    version: 1,
    codeScheme: "chichu",
    edgeBuffer: isEdgeBuffer(candidate.edgeBuffer)
      ? candidate.edgeBuffer
      : DEFAULT_BLD_SETTINGS.edgeBuffer,
    cornerBuffer: isCornerBuffer(candidate.cornerBuffer)
      ? candidate.cornerBuffer
      : DEFAULT_BLD_SETTINGS.cornerBuffer,
    orientation: { up, front },
  };
}

export function normalizeAppSettings(value: unknown): AppSettingsV2 {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  const candidate = value as {
    version?: unknown;
    ai?: {
      enabled?: unknown;
    };
    display?: {
      bldRecommendedCodeCloseTime?: unknown;
    };
    methods?: {
      cfop?: {
        crossColors?: unknown;
      };
      bld?: unknown;
    };
  };
  if (candidate.version !== 1 && candidate.version !== 2) {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  return {
    version: 2,
    ai: {
      enabled: candidate.ai?.enabled === true,
    },
    display: {
      bldRecommendedCodeCloseTime: isBldRecommendedCodeCloseTime(
        candidate.display?.bldRecommendedCodeCloseTime,
      )
        ? candidate.display.bldRecommendedCodeCloseTime
        : DEFAULT_APP_SETTINGS.display.bldRecommendedCodeCloseTime,
    },
    methods: {
      cfop: {
        crossColors: normalizeCrossColors(
          candidate.methods?.cfop?.crossColors,
        ),
      },
      bld:
        candidate.version === 2
          ? normalizeBldSettings(candidate.methods?.bld)
          : structuredClone(DEFAULT_BLD_SETTINGS),
    },
  };
}
