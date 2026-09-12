import {
  formulaKey,
  type FormulaType,
} from "./bldLibraryTypes";
import {
  bldKnowledgeCardId,
  type BldKnowledgeItemType,
} from "./bldMemory";
import type { BldCodeUnit } from "./bldProgressTypes";
import {
  areSameBldPiece,
  CORNER_BUFFER_STICKERS,
  EDGE_BUFFER_STICKERS,
  type BldSettings,
  type BldSolveCode,
  type CornerBufferSticker,
  type EdgeBufferSticker,
} from "./bldTypes";

export interface BldTrainingCard {
  id: string;
  itemType: BldKnowledgeItemType;
  itemKey: string;
  displayCode: string;
  hasMaterial: boolean;
}

function addCard(
  cards: Map<string, BldTrainingCard>,
  itemType: BldKnowledgeItemType,
  itemKey: string,
  displayCode: string,
  hasMaterial: boolean,
): void {
  const id = bldKnowledgeCardId(itemType, itemKey);
  if (!cards.has(id)) {
    cards.set(id, { id, itemType, itemKey, displayCode, hasMaterial });
  }
}

function formulaCard(
  type: FormulaType,
  buffer: EdgeBufferSticker | CornerBufferSticker,
  targets: [
    EdgeBufferSticker | CornerBufferSticker,
    EdgeBufferSticker | CornerBufferSticker,
  ],
  displayCode: string,
  filledFormulaKeys: ReadonlySet<string>,
): BldTrainingCard {
  const itemKey = formulaKey({ type, buffer, hardCode: targets });
  return {
    id: bldKnowledgeCardId("formula", itemKey),
    itemType: "formula",
    itemKey,
    displayCode,
    hasMaterial: filledFormulaKeys.has(itemKey),
  };
}

export function parseBldFormulaTrainingCards(
  type: FormulaType,
  displayCode: string,
  targets: readonly string[],
  settings: BldSettings,
  filledFormulaKeys: ReadonlySet<string>,
): BldTrainingCard[] {
  const stickers = type === "edge"
    ? EDGE_BUFFER_STICKERS
    : CORNER_BUFFER_STICKERS;
  if (
    targets.length !== 2 ||
    targets.some((target) => !(stickers as readonly string[]).includes(target))
  ) {
    return [];
  }
  const buffer = type === "edge"
    ? settings.edgeBuffer
    : settings.cornerBuffer;
  if (targets.some((target) => areSameBldPiece(target, buffer))) {
    return [];
  }
  const targetPair = targets as [
    EdgeBufferSticker | CornerBufferSticker,
    EdgeBufferSticker | CornerBufferSticker,
  ];
  const direct = formulaCard(
    type,
    buffer,
    targetPair,
    displayCode,
    filledFormulaKeys,
  );
  const floating = settings.version === 3
    ? type === "edge"
      ? settings.edgeFloatingPosition
      : settings.cornerFloatingPosition
    : null;
  if (
    direct.hasMaterial ||
    !floating ||
    targetPair.includes(floating) ||
    areSameBldPiece(floating, buffer)
  ) {
    return [direct];
  }
  const letters = type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  const firstLetter = (letters as Readonly<Record<string, string>>)[targetPair[0]];
  const floatingLetter = (letters as Readonly<Record<string, string>>)[floating];
  const secondLetter = (letters as Readonly<Record<string, string>>)[targetPair[1]];
  if (!firstLetter || !floatingLetter || !secondLetter) {
    return [direct];
  }
  const cards = [
    formulaCard(
      type,
      buffer,
      [targetPair[0], floating],
      `${firstLetter}${floatingLetter}`,
      filledFormulaKeys,
    ),
    formulaCard(
      type,
      buffer,
      [floating, targetPair[1]],
      `${floatingLetter}${secondLetter}`,
      filledFormulaKeys,
    ),
  ];
  return [...new Map(cards.map((card) => [card.id, card])).values()];
}

function appendPairCards(
  cards: Map<string, BldTrainingCard>,
  type: FormulaType,
  letters: readonly string[],
  targets: readonly (EdgeBufferSticker | CornerBufferSticker)[],
  settings: BldSettings,
  filledFormulaKeys: ReadonlySet<string>,
  filledMnemonicCodes: ReadonlySet<string>,
): void {
  for (let index = 0; index + 1 < letters.length; index += 2) {
    const displayCode = `${letters[index]}${letters[index + 1]}`;
    addCard(
      cards,
      "mnemonic",
      displayCode,
      displayCode,
      filledMnemonicCodes.has(displayCode),
    );

    for (const card of parseBldFormulaTrainingCards(
      type,
      displayCode,
      targets.slice(index, index + 2),
      settings,
      filledFormulaKeys,
    )) {
      if (!cards.has(card.id)) {
        cards.set(card.id, card);
      }
    }
  }
}

export function parseBldTrainingCards(
  code: BldSolveCode,
  settings: BldSettings,
  filledFormulaKeys: ReadonlySet<string>,
  filledMnemonicCodes: ReadonlySet<string>,
): BldTrainingCard[] {
  const cards = new Map<string, BldTrainingCard>();
  appendPairCards(
    cards,
    "edge",
    code.edges,
    code.edgeTargets,
    settings,
    filledFormulaKeys,
    filledMnemonicCodes,
  );
  appendPairCards(
    cards,
    "corner",
    code.corners,
    code.cornerTargets,
    settings,
    filledFormulaKeys,
    filledMnemonicCodes,
  );
  return [...cards.values()];
}

function unitCardPairs(
  unit: BldCodeUnit,
  settings: BldSettings,
): Array<{
  type: FormulaType;
  displayCode: string;
  targets: string[];
}> {
  if (unit.kind === "parity") {
    return [];
  }
  const type = unit.kind === "edge-cycle" ? "edge" : "corner";
  const targets = type === "edge" ? unit.edgeTargets : unit.cornerTargets;
  const letters = type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  const pairs: Array<{
    type: FormulaType;
    displayCode: string;
    targets: string[];
  }> = [];
  for (let index = 0; index + 1 < targets.length; index += 2) {
    const pair = targets.slice(index, index + 2);
    const displayCode = pair.map(
      (target) => (letters as Readonly<Record<string, string>>)[target],
    ).join("");
    if (displayCode.length === 2) {
      pairs.push({ type, displayCode, targets: pair });
    }
  }
  return pairs;
}

export function parseBldProgressTrainingCards(
  formulaUnits: readonly BldCodeUnit[],
  mnemonicUnits: readonly BldCodeUnit[],
  settings: BldSettings,
  filledFormulaKeys: ReadonlySet<string>,
  filledMnemonicCodes: ReadonlySet<string>,
): BldTrainingCard[] {
  const cards = new Map<string, BldTrainingCard>();
  for (const unit of mnemonicUnits) {
    for (const pair of unitCardPairs(unit, settings)) {
      addCard(
        cards,
        "mnemonic",
        pair.displayCode,
        pair.displayCode,
        filledMnemonicCodes.has(pair.displayCode),
      );
    }
  }
  for (const unit of formulaUnits) {
    if (unit.source !== "player") {
      continue;
    }
    for (const pair of unitCardPairs(unit, settings)) {
      for (const card of parseBldFormulaTrainingCards(
        pair.type,
        pair.displayCode,
        pair.targets,
        settings,
        filledFormulaKeys,
      )) {
        if (!cards.has(card.id)) {
          cards.set(card.id, card);
        }
      }
    }
  }
  return [...cards.values()];
}

export function parseBldManualFormulaTrainingCards(
  type: FormulaType,
  code: string,
  settings: BldSettings,
  filledFormulaKeys: ReadonlySet<string>,
): BldTrainingCard[] {
  const normalizedCode = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalizedCode)) {
    throw new Error("请输入两个有效字母");
  }
  const letters = type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  const buffer = type === "edge"
    ? settings.edgeBuffer
    : settings.cornerBuffer;
  const targets = [...normalizedCode].map((letter) =>
    Object.entries(letters).filter(
      ([target, value]) =>
        value === letter && !areSameBldPiece(target, buffer),
    ).map(([target]) => target)
  );
  if (targets.some((matches) => matches.length !== 1)) {
    throw new Error("code 无法按本局字母设置映射");
  }
  if (areSameBldPiece(targets[0][0], targets[1][0])) {
    throw new Error("两个字母不能指向同一个块");
  }
  return parseBldFormulaTrainingCards(
    type,
    normalizedCode,
    [targets[0][0], targets[1][0]],
    settings,
    filledFormulaKeys,
  );
}
