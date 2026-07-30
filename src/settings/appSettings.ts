import type { CfopCrossColor } from "../types/records";

export const APP_SETTINGS_STORAGE_KEY = "cube-pulse.settings.v1";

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

export const DEFAULT_APP_SETTINGS: AppSettingsV1 = {
  version: 1,
  ai: {
    enabled: false,
  },
  methods: {
    cfop: {
      crossColors: ["white", "yellow"],
    },
  },
};

const COLOR_ORDER: readonly CfopCrossColor[] = ["white", "yellow"];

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

export function normalizeAppSettings(value: unknown): AppSettingsV1 {
  if (!value || typeof value !== "object") {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  const candidate = value as {
    version?: unknown;
    ai?: {
      enabled?: unknown;
    };
    methods?: {
      cfop?: {
        crossColors?: unknown;
      };
    };
  };
  if (candidate.version !== 1) {
    return structuredClone(DEFAULT_APP_SETTINGS);
  }
  return {
    version: 1,
    ai: {
      enabled: candidate.ai?.enabled === true,
    },
    methods: {
      cfop: {
        crossColors: normalizeCrossColors(
          candidate.methods?.cfop?.crossColors,
        ),
      },
    },
  };
}
