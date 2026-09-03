import { useId, useRef, useState } from "react";
import {
  formulaKey,
  FormulaEntryV1,
  FormulaType,
  MnemonicEntryV1,
} from "../bld/bldLibraryTypes";
import {
  bldReviewCardId,
  getBldFamiliarity,
  type BldReviewCardV1,
  type BldReviewHandler,
  type BldReviewItemType,
  type BldReviewRating,
} from "../bld/bldMemory";
import type { BldCodeHoverSettings } from "../settings/appSettings";
import type { FormulaLibraryPrefill } from "./FormulaLibraryDialog";

function samePiece(left: string, right: string): boolean {
  return [...left].sort().join("") === [...right].sort().join("");
}

const REVIEW_RATINGS: readonly {
  value: BldReviewRating;
  label: string;
}[] = [
  { value: "again", label: "忘记" },
  { value: "hard", label: "困难" },
  { value: "good", label: "记得" },
  { value: "easy", label: "简单" },
];

function MemoryReviewControls({
  label,
  code,
  itemType,
  itemKey,
  card,
  showFamiliarity,
  showRating,
  onReview,
}: {
  label: string;
  code: string;
  itemType: BldReviewItemType;
  itemKey: string;
  card?: BldReviewCardV1;
  showFamiliarity: boolean;
  showRating: boolean;
  onReview?: BldReviewHandler;
}): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRating, setSelectedRating] =
    useState<BldReviewRating | null>(null);
  const baseCard = useRef<BldReviewCardV1 | null | undefined>(undefined);
  const reviewedAt = useRef<Date | null>(null);
  return (
    <div className="bld-memory-review">
      {showFamiliarity ? (
        <span>{label}熟悉度：{getBldFamiliarity(card)}%</span>
      ) : null}
      {showRating && onReview ? (
        <div className="bld-memory-rating" aria-label={`${label}熟悉度评分`}>
          {REVIEW_RATINGS.map((rating) => (
            <button
              key={rating.value}
              type="button"
              disabled={busy}
              className={
                selectedRating === rating.value ? "is-selected" : undefined
              }
              aria-pressed={selectedRating === rating.value}
              aria-label={`${code} ${label}评分：${rating.label}`}
              onClick={() => {
                if (selectedRating === rating.value) {
                  return;
                }
                const occurrenceTime = reviewedAt.current ?? new Date();
                reviewedAt.current = occurrenceTime;
                setBusy(true);
                setError(null);
                void onReview(
                  itemType,
                  itemKey,
                  rating.value,
                  baseCard.current,
                  occurrenceTime,
                )
                  .then((result) => {
                    baseCard.current = result.baseCard;
                    setSelectedRating(rating.value);
                  })
                  .catch((reviewError: unknown) =>
                    setError(
                      reviewError instanceof Error
                        ? reviewError.message
                        : "评分保存失败",
                    )
                  )
                  .finally(() => setBusy(false));
              }}
            >
              {rating.label}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <span className="bld-memory-error" role="status">{error}</span> : null}
    </div>
  );
}

function BldCodeToken({
  type,
  code,
  targets,
  buffer,
  hoverSettings,
  formulas,
  mnemonics,
  reviewCards,
  onAddFormula,
  onAddMnemonic,
  onReview,
}: {
  type: FormulaType;
  code: string;
  targets: readonly string[];
  buffer: string;
  hoverSettings: BldCodeHoverSettings;
  formulas: readonly FormulaEntryV1[];
  mnemonics: readonly MnemonicEntryV1[];
  reviewCards: readonly BldReviewCardV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
  onReview?: BldReviewHandler;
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
        {mnemonic &&
        (hoverSettings.showFamiliarity ||
          (hoverSettings.showRating && Boolean(onReview))) ? (
          <MemoryReviewControls
            label="联想词"
            code={code}
            itemType="mnemonic"
            itemKey={mnemonic.code}
            card={reviewCards.find(
              (card) => card.id === bldReviewCardId("mnemonic", mnemonic.code),
            )}
            showFamiliarity={hoverSettings.showFamiliarity}
            showRating={hoverSettings.showRating}
            onReview={onReview}
          />
        ) : null}
        {formula && hoverSettings.showAlgorithm ? (
          <span>公式：{formula.algorithm}</span>
        ) : null}
        {formula && hoverSettings.showCommutator ? (
          <span>交换子：{formula.commutator}</span>
        ) : null}
        {formula &&
        (hoverSettings.showFamiliarity ||
          (hoverSettings.showRating && Boolean(onReview))) ? (
          <MemoryReviewControls
            label="公式"
            code={code}
            itemType="formula"
            itemKey={formulaKey(formula)}
            card={reviewCards.find(
              (card) =>
                card.id === bldReviewCardId("formula", formulaKey(formula)),
            )}
            showFamiliarity={hoverSettings.showFamiliarity}
            showRating={hoverSettings.showRating}
            onReview={onReview}
          />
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
  reviewCards = [],
  onAddFormula,
  onAddMnemonic,
  onReview,
}: {
  type: FormulaType;
  letters: readonly string[];
  targets: readonly string[];
  buffer: string;
  hoverSettings: BldCodeHoverSettings;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV1[];
  reviewCards?: readonly BldReviewCardV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
  onReview?: BldReviewHandler;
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
                  reviewCards={reviewCards}
                  onAddFormula={onAddFormula}
                  onAddMnemonic={onAddMnemonic}
                  onReview={onReview}
                />
              ) : pair.join("")}
            </span>
          );
        },
      )}
    </>
  );
}
