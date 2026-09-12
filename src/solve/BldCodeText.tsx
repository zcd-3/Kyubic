import { Fragment, useId } from "react";
import {
  formulaKey,
  type FormulaEntryV1,
  type FormulaType,
  type MnemonicEntryV2,
} from "../bld/bldLibraryTypes";
import {
  bldKnowledgeCardId,
  getBldFamiliarity,
  type BldKnowledgeCardV1,
} from "../bld/bldMemory";
import { parseBldFormulaTrainingCards } from "../bld/bldTrainingCards";
import type { BldSettings } from "../bld/bldTypes";
import type { BldCodeHoverSettings } from "../settings/appSettings";
import type { FormulaLibraryPrefill } from "./FormulaLibraryDialog";

function KnowledgeFamiliarity({
  label,
  card,
}: {
  label: string;
  card?: BldKnowledgeCardV1;
}): React.JSX.Element {
  return (
    <div className="bld-memory-review">
      <span>{label}熟悉度：{Math.round(getBldFamiliarity(card) * 100)}%</span>
    </div>
  );
}

function BldCodeToken({
  type,
  code,
  targets,
  settings,
  hoverSettings,
  formulas,
  mnemonics,
  knowledgeCards,
  onAddFormula,
  onAddMnemonic,
}: {
  type: FormulaType;
  code: string;
  targets: readonly string[];
  settings: BldSettings;
  hoverSettings: BldCodeHoverSettings;
  formulas: readonly FormulaEntryV1[];
  mnemonics: readonly MnemonicEntryV2[];
  knowledgeCards: readonly BldKnowledgeCardV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
}): React.JSX.Element {
  const tooltipId = useId();
  const mnemonic = hoverSettings.mnemonicEnabled
    ? mnemonics.find((entry) => entry.code === code)
    : undefined;
  const formulaByKey = new Map(formulas.flatMap((entry) =>
    Array.isArray(entry?.hardCode) && entry.hardCode.length === 2
      ? [[formulaKey(entry), entry] as const]
      : []
  ));
  const formulaCards = hoverSettings.formulaEnabled
    ? parseBldFormulaTrainingCards(
        type,
        code,
        targets,
        settings,
        new Set(formulaByKey.keys()),
      )
    : [];
  const canAddMnemonic = hoverSettings.mnemonicEnabled && !mnemonic;
  const hasTooltip = Boolean(
    mnemonic ||
    formulaCards.length > 0 ||
    canAddMnemonic,
  );

  if (!hasTooltip) {
    return <span className="bld-code-token">{code}</span>;
  }

  return (
    <span
      className="bld-code-token has-tooltip"
      tabIndex={0}
      aria-describedby={tooltipId}
    >
      {code}
      <span id={tooltipId} className="bld-code-tooltip" role="tooltip">
        {mnemonic ? <span>联想词：{mnemonic.word}</span> : null}
        {mnemonic &&
        hoverSettings.showFamiliarity ? (
          <KnowledgeFamiliarity
            label="联想词"
            card={knowledgeCards.find(
              (card) => card.id === bldKnowledgeCardId("mnemonic", mnemonic.code),
            )}
          />
        ) : null}
        {formulaCards.map((card) => {
          const formula = formulaByKey.get(card.itemKey);
          return (
            <Fragment key={card.id}>
              {formula && hoverSettings.showAlgorithm ? (
                <span>公式（{card.displayCode}）：{formula.algorithm}</span>
              ) : null}
              {formula && hoverSettings.showCommutator ? (
                <span>交换子（{card.displayCode}）：{formula.commutator}</span>
              ) : null}
              {hoverSettings.showFamiliarity ? (
                <KnowledgeFamiliarity
                  label={`公式（${card.displayCode}）`}
                  card={knowledgeCards.find(
                    (knowledgeCard) => knowledgeCard.id === card.id,
                  )}
                />
              ) : null}
              {!formula ? (
                <button
                  type="button"
                  onClick={() => onAddFormula?.({
                    type,
                    code: card.displayCode,
                  })}
                >
                  新增公式（{card.displayCode}）
                </button>
              ) : null}
            </Fragment>
          );
        })}
        {canAddMnemonic ? (
          <button type="button" onClick={() => onAddMnemonic?.(code)}>
            新增联想词
          </button>
        ) : null}
      </span>
    </span>
  );
}

export function BldCodeText({
  type,
  letters,
  targets,
  settings,
  hoverSettings,
  formulas = [],
  mnemonics = [],
  knowledgeCards = [],
  onAddFormula,
  onAddMnemonic,
}: {
  type: FormulaType;
  letters: readonly string[];
  targets: readonly string[];
  settings: BldSettings;
  hoverSettings: BldCodeHoverSettings;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV2[];
  knowledgeCards?: readonly BldKnowledgeCardV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
}): React.JSX.Element {
  if (letters.length === 0) {
    return <span className="bld-code-solved">已复原</span>;
  }
  return (
    <>
      {Array.from(
        { length: Math.ceil(letters.length / 2) },
        (_, index) => {
          const offset = index * 2;
          const pair = letters.slice(offset, offset + 2);
          const targetPair = targets.slice(offset, offset + 2);
          return (
            <span key={`${offset}-${pair.join("")}`} className="bld-code-pair">
              {index > 0 ? " " : null}
              {pair.length === 2 ? (
                <BldCodeToken
                  type={type}
                  code={pair.join("")}
                  targets={targetPair}
                  settings={settings}
                  hoverSettings={hoverSettings}
                  formulas={formulas}
                  mnemonics={mnemonics}
                  knowledgeCards={knowledgeCards}
                  onAddFormula={onAddFormula}
                  onAddMnemonic={onAddMnemonic}
                />
              ) : pair.join("")}
            </span>
          );
        },
      )}
    </>
  );
}
