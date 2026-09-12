import { describe, expect, it } from "vitest";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import {
  parseBldFormulaTrainingCards,
  parseBldManualFormulaTrainingCards,
  parseBldProgressTrainingCards,
  parseBldTrainingCards,
} from "./bldTrainingCards";
import type { BldSolveCode } from "./bldTypes";

const code: BldSolveCode = {
  version: 2,
  scheme: "chichu",
  edgeTargets: ["UR", "UB", "UL", "DL"],
  cornerTargets: ["UBL", "DRF"],
  edges: ["G", "E", "C", "K"],
  corners: ["D", "X"],
  display: { edges: "GE CK", corners: "DX" },
};

describe("BLD training card parsing", () => {
  it("uses visible actual steps for formulas and the hidden actual chain for mnemonics", () => {
    const formulaUnits = [
      {
        id: "player-1",
        kind: "corner-cycle" as const,
        label: "角FG",
        edgeTargets: [],
        cornerTargets: ["BLU", "URB"],
        source: "player" as const,
        stepId: "bld-1" as const,
      },
      {
        id: "player-2",
        kind: "corner-cycle" as const,
        label: "角GQ",
        edgeTargets: [],
        cornerTargets: ["URB", "LBD"],
        source: "player" as const,
        stepId: "bld-2" as const,
      },
    ];
    const mnemonicUnits = [{
      id: "mnemonic-1",
      kind: "corner-cycle" as const,
      label: "角FQ",
      edgeTargets: [],
      cornerTargets: ["BLU", "LBD"],
      source: "player" as const,
    }];

    const cards = parseBldProgressTrainingCards(
      formulaUnits,
      mnemonicUnits,
      DEFAULT_BLD_SETTINGS,
      new Set([
        "corner|UFR|BLU|URB",
        "corner|UFR|URB|LBD",
      ]),
      new Set(["FQ", "FG", "GQ"]),
    );

    expect(cards.map((card) => card.id)).toEqual([
      "mnemonic:FQ",
      "formula:corner|UFR|BLU|URB",
      "formula:corner|UFR|URB|LBD",
    ]);
  });

  it("creates serializable mnemonic and stable-target formula cards even when material is missing", () => {
    const cards = parseBldTrainingCards(
      code,
      DEFAULT_BLD_SETTINGS,
      new Set([
        "edge|UF|UR|UB",
        "corner|UFR|UBL|DRF",
      ]),
      new Set(["GE"]),
    );

    expect(cards).toEqual([
      {
        id: "mnemonic:GE",
        itemType: "mnemonic",
        itemKey: "GE",
        displayCode: "GE",
        hasMaterial: true,
      },
      {
        id: "formula:edge|UF|UR|UB",
        itemType: "formula",
        itemKey: "edge|UF|UR|UB",
        displayCode: "GE",
        hasMaterial: true,
      },
      {
        id: "mnemonic:CK",
        itemType: "mnemonic",
        itemKey: "CK",
        displayCode: "CK",
        hasMaterial: false,
      },
      {
        id: "formula:edge|UF|UL|UB",
        itemType: "formula",
        itemKey: "edge|UF|UL|UB",
        displayCode: "CE",
        hasMaterial: false,
      },
      {
        id: "formula:edge|UF|UB|DL",
        itemType: "formula",
        itemKey: "edge|UF|UB|DL",
        displayCode: "EK",
        hasMaterial: false,
      },
      {
        id: "mnemonic:DX",
        itemType: "mnemonic",
        itemKey: "DX",
        displayCode: "DX",
        hasMaterial: false,
      },
      {
        id: "formula:corner|UFR|UBL|DRF",
        itemType: "formula",
        itemKey: "corner|UFR|UBL|DRF",
        displayCode: "DX",
        hasMaterial: true,
      },
    ]);
    expect(JSON.parse(JSON.stringify(cards))).toEqual(cards);
  });

  it("deduplicates repeated card IDs and skips odd parity tails", () => {
    const cards = parseBldTrainingCards(
      {
        ...code,
        edgeTargets: ["UR", "UB", "UR", "UB", "UL"],
        cornerTargets: ["UBL"],
        edges: ["G", "E", "G", "E", "C"],
        corners: ["D"],
      },
      DEFAULT_BLD_SETTINGS,
      new Set(),
      new Set(),
    );

    expect(cards.map((card) => card.id)).toEqual([
      "mnemonic:GE",
      "formula:edge|UF|UR|UB",
    ]);
  });

  it("keeps formula identity stable while preserving the displayed custom code", () => {
    const cards = parseBldTrainingCards(
      {
        ...code,
        edgeTargets: ["UR", "UB"],
        cornerTargets: [],
        edges: ["Q", "R"],
        corners: [],
      },
      {
        ...structuredClone(DEFAULT_BLD_SETTINGS),
        letters: {
          ...structuredClone(DEFAULT_BLD_SETTINGS.letters),
          edges: {
            ...DEFAULT_BLD_SETTINGS.letters.edges,
            UR: "Q",
            UB: "R",
          },
        },
      },
      new Set(["edge|UF|UR|UB"]),
      new Set(["QR"]),
    );

    expect(cards.map(({ id, displayCode }) => ({ id, displayCode }))).toEqual([
      { id: "mnemonic:QR", displayCode: "QR" },
      { id: "formula:edge|UF|UR|UB", displayCode: "QR" },
    ]);
  });

  it("prefers a filled direct formula and keeps a missing formula that contains the floating position", () => {
    expect(parseBldFormulaTrainingCards(
      "edge",
      "GC",
      ["UR", "UL"],
      DEFAULT_BLD_SETTINGS,
      new Set(["edge|UF|UR|UL"]),
    )).toEqual([{
      id: "formula:edge|UF|UR|UL",
      itemType: "formula",
      itemKey: "edge|UF|UR|UL",
      displayCode: "GC",
      hasMaterial: true,
    }]);

    expect(parseBldFormulaTrainingCards(
      "edge",
      "GE",
      ["UR", "UB"],
      DEFAULT_BLD_SETTINGS,
      new Set(),
    )).toEqual([{
      id: "formula:edge|UF|UR|UB",
      itemType: "formula",
      itemKey: "edge|UF|UR|UB",
      displayCode: "GE",
      hasMaterial: false,
    }]);
  });

  it("splits a missing direct formula once and checks each child independently", () => {
    expect(parseBldFormulaTrainingCards(
      "edge",
      "GC",
      ["UR", "UL"],
      DEFAULT_BLD_SETTINGS,
      new Set(["edge|UF|UR|UB"]),
    )).toEqual([
      {
        id: "formula:edge|UF|UR|UB",
        itemType: "formula",
        itemKey: "edge|UF|UR|UB",
        displayCode: "GE",
        hasMaterial: true,
      },
      {
        id: "formula:edge|UF|UB|UL",
        itemType: "formula",
        itemKey: "edge|UF|UB|UL",
        displayCode: "EC",
        hasMaterial: false,
      },
    ]);
  });

  it("uses stable corner targets and the active custom letters for split display codes", () => {
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    const formerY = Object.entries(settings.letters.corners)
      .find(([, letter]) => letter === "Y")![0] as keyof typeof settings.letters.corners;
    const formerA = Object.entries(settings.letters.corners)
      .find(([, letter]) => letter === "A")![0] as keyof typeof settings.letters.corners;
    settings.letters.corners[formerY] = settings.letters.corners.UBL;
    settings.letters.corners[formerA] = settings.letters.corners.DRF;
    settings.letters.corners.UBL = "Y";
    settings.letters.corners.DRF = "A";

    expect(parseBldFormulaTrainingCards(
      "corner",
      "YA",
      ["UBL", "DRF"],
      settings,
      new Set(),
    ).map(({ id, displayCode }) => ({ id, displayCode }))).toEqual([
      { id: "formula:corner|UFR|UBL|URB", displayCode: "YG" },
      { id: "formula:corner|UFR|URB|DRF", displayCode: "GA" },
    ]);
  });

  it("maps a manual DNF formula with the solve settings and applies floating splits", () => {
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    const formerY = Object.entries(settings.letters.corners)
      .find(([, letter]) => letter === "Y")![0] as keyof typeof settings.letters.corners;
    const formerA = Object.entries(settings.letters.corners)
      .find(([, letter]) => letter === "A")![0] as keyof typeof settings.letters.corners;
    settings.letters.corners[formerY] = settings.letters.corners.UBL;
    settings.letters.corners[formerA] = settings.letters.corners.DRF;
    settings.letters.corners.UBL = "Y";
    settings.letters.corners.DRF = "A";

    expect(parseBldManualFormulaTrainingCards(
      "corner",
      "ya",
      settings,
      new Set(),
    ).map(({ id, displayCode }) => ({ id, displayCode }))).toEqual([
      { id: "formula:corner|UFR|UBL|URB", displayCode: "YG" },
      { id: "formula:corner|UFR|URB|DRF", displayCode: "GA" },
    ]);
  });

  it("rejects a manual DNF formula that cannot map through the solve snapshot", () => {
    expect(() => parseBldManualFormulaTrainingCards(
      "edge",
      "?A",
      DEFAULT_BLD_SETTINGS,
      new Set(),
    )).toThrow(/两个有效字母/);
    expect(() => parseBldManualFormulaTrainingCards(
      "edge",
      "ZZ",
      DEFAULT_BLD_SETTINGS,
      new Set(),
    )).toThrow(/无法按本局字母设置映射|同一个块/);
  });
});
