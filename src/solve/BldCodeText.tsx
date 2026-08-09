import { useId } from "react";
import type {
  FormulaEntryV1,
  FormulaType,
  MnemonicEntryV1,
} from "../bld/bldLibraryTypes";
import type { BldCodeHoverSettings } from "../settings/appSettings";
import type { FormulaLibraryPrefill } from "./FormulaLibraryDialog";

function samePiece(left: string, right: string): boolean {
  return [...left].sort().join("") === [...right].sort().join("");
}

function BldCodeToken({
  type,
  code,
  targets,
  buffer,
  hoverSettings,
  formulas,
  mnemonics,
  onAddFormula,
  onAddMnemonic,
}: {
  type: FormulaType;
  code: string;
  targets: readonly string[];
  buffer: string;
  hoverSettings: BldCodeHoverSettings;
  formulas: readonly FormulaEntryV1[];
  mnemonics: readonly MnemonicEntryV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
}): React.JSX.Element {
  const tooltipId = useId();
  const mnemonic = hoverSettings.mnemonicEnabled
    ? mnemonics.find((entry) => entry.code === code)
    : undefined;
  const formula = hoverSettings.formulaEnabled
    ? formulas.find(
        (entry) =>
          Array.isArray(entry?.hardCode) &&
          entry.type === type &&
          entry.buffer === buffer &&
          entry.hardCode[0] === targets[0] &&
          entry.hardCode[1] === targets[1],
      )
    : undefined;
  const canAddFormula =
    hoverSettings.formulaEnabled &&
    !formula &&
    targets.length === 2 &&
    targets.every((target) => !samePiece(target, buffer));
  const canAddMnemonic = hoverSettings.mnemonicEnabled && !mnemonic;
  const hasTooltip = Boolean(
    mnemonic ||
    formula ||
    canAddFormula ||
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
        {formula && hoverSettings.showAlgorithm ? (
          <span>公式：{formula.algorithm}</span>
        ) : null}
        {formula && hoverSettings.showCommutator ? (
          <span>交换子：{formula.commutator}</span>
        ) : null}
        {canAddMnemonic ? (
          <button type="button" onClick={() => onAddMnemonic?.(code)}>
            新增联想词
          </button>
        ) : null}
        {canAddFormula ? (
          <button
            type="button"
            onClick={() => onAddFormula?.({ type, code })}
          >
            新增公式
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
  buffer,
  hoverSettings,
  formulas = [],
  mnemonics = [],
  onAddFormula,
  onAddMnemonic,
}: {
  type: FormulaType;
  letters: readonly string[];
  targets: readonly string[];
  buffer: string;
  hoverSettings: BldCodeHoverSettings;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV1[];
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
                  buffer={buffer}
                  hoverSettings={hoverSettings}
                  formulas={formulas}
                  mnemonics={mnemonics}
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
