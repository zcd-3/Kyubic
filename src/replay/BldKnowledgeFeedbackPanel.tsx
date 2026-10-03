import { useId, useMemo, useState } from "react";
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
  type BldKnowledgeIssue,
} from "../bld/bldMemory";
import {
  parseBldManualFormulaTrainingCards,
  type BldTrainingCard,
} from "../bld/bldTrainingCards";
import type { BldCodeHoverSettings } from "../settings/appSettings";
import type { BldSolveRecord } from "../types/records";
import type { FormulaLibraryPrefill } from "../solve/FormulaLibraryDialog";

function MnemonicCode({
  code,
  hoverSettings,
  mnemonics,
  knowledgeCards,
}: {
  code: string;
  hoverSettings: BldCodeHoverSettings;
  mnemonics: readonly MnemonicEntryV2[];
  knowledgeCards: readonly BldKnowledgeCardV1[];
}): React.JSX.Element {
  const tooltipId = useId();
  const mnemonic = hoverSettings.mnemonicEnabled
    ? mnemonics.find((entry) => entry.code === code)
    : undefined;
  if (!mnemonic) {
    return <>{code}</>;
  }
  return (
    <span
      className="bld-code-token has-tooltip"
      tabIndex={0}
      aria-describedby={tooltipId}
    >
      {code}
      <span id={tooltipId} className="bld-code-tooltip" role="tooltip">
        <span>联想词：{mnemonic.word}</span>
        {hoverSettings.showFamiliarity ? (
          <div className="bld-memory-review">
            <span>
              联想词熟悉度：{Math.round(getBldFamiliarity(
                knowledgeCards.find(
                  (card) => card.id === bldKnowledgeCardId("mnemonic", code),
                ),
              ) * 100)}%
            </span>
          </div>
        ) : null}
      </span>
    </span>
  );
}

function CardIssues({
  title,
  cards,
  issues,
  hoverSettings,
  mnemonics = [],
  knowledgeCards = [],
  onAdd,
  onChange,
}: {
  title: string;
  cards: readonly BldTrainingCard[];
  issues: readonly BldKnowledgeIssue[];
  hoverSettings?: BldCodeHoverSettings;
  mnemonics?: readonly MnemonicEntryV2[];
  knowledgeCards?: readonly BldKnowledgeCardV1[];
  onAdd?(card: BldTrainingCard): void;
  onChange(issues: BldKnowledgeIssue[]): void;
}): React.JSX.Element {
  const issueById = new Map(issues.map((issue) => [issue.cardId, issue.feedback]));
  const setFeedback = (
    cardId: string,
    feedback: "" | BldKnowledgeIssue["feedback"],
  ): void => {
    onChange([
      ...issues.filter((issue) => issue.cardId !== cardId),
      ...(feedback ? [{ cardId, feedback }] : []),
    ]);
  };
  return (
    <fieldset className="bld-feedback-group">
      <legend>
        <span>{title}</span>
        <small>{cards.length} 项</small>
      </legend>
      {cards.length === 0 ? (
        <p className="bld-feedback-empty">本局没有对应内容</p>
      ) : cards.map((card) => {
        const selected = issueById.get(card.id);
        return (
          <div key={card.id} className="bld-feedback-card">
            <span className="bld-feedback-card-copy">
              <strong>
                {card.itemType === "mnemonic" && hoverSettings ? (
                  <MnemonicCode
                    code={card.displayCode}
                    hoverSettings={hoverSettings}
                    mnemonics={mnemonics}
                    knowledgeCards={knowledgeCards}
                  />
                ) : card.displayCode}
              </strong>
              {!card.hasMaterial && onAdd ? (
                <button
                  type="button"
                  className="bld-feedback-add"
                  aria-label={`新增${title} ${card.displayCode}`}
                  onClick={() => onAdd(card)}
                >
                  新增
                </button>
              ) : null}
            </span>
            <div
              className="bld-feedback-rating"
              role="group"
              aria-label={`${card.displayCode} 评分`}
            >
              <button
                type="button"
                className={
                  selected === "hesitated"
                    ? "is-hesitated is-selected"
                    : "is-hesitated"
                }
                aria-pressed={selected === "hesitated"}
                onClick={() => setFeedback(
                  card.id,
                  selected === "hesitated" ? "" : "hesitated",
                )}
              >
                模糊
              </button>
              <button
                type="button"
                className={
                  selected === "forgotten"
                    ? "is-forgotten is-selected"
                    : "is-forgotten"
                }
                aria-pressed={selected === "forgotten"}
                onClick={() => setFeedback(
                  card.id,
                  selected === "forgotten" ? "" : "forgotten",
                )}
              >
                忘记
              </button>
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

export function BldKnowledgeFeedbackPanel({
  record,
  formulas,
  mnemonics = [],
  knowledgeCards = [],
  hoverSettings,
  issues,
  onAddFormula,
  onAddMnemonic,
  onIssuesChange,
}: {
  record: BldSolveRecord;
  formulas: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV2[];
  knowledgeCards?: readonly BldKnowledgeCardV1[];
  hoverSettings: BldCodeHoverSettings;
  issues: readonly BldKnowledgeIssue[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
  onIssuesChange(issues: BldKnowledgeIssue[]): void;
}): React.JSX.Element {
  const [manualType, setManualType] = useState<FormulaType>("edge");
  const [manualCode, setManualCode] = useState("");
  const [manualCards, setManualCards] = useState<BldTrainingCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const cards = useMemo(() => {
    const values = new Map<string, BldTrainingCard>();
    for (const card of [...(record.bld.trainingCards ?? []), ...manualCards]) {
      values.set(card.id, card);
    }
    return [...values.values()];
  }, [manualCards, record.bld.trainingCards]);
  const mnemonicCards = cards.filter((card) => card.itemType === "mnemonic");
  const formulaCards = cards.filter((card) => card.itemType === "formula");

  return (
    <section className="bld-feedback-panel" aria-label="本局反馈">
      <header className="bld-feedback-heading">
        <h4>复盘</h4>
        <strong className={`bld-feedback-outcome is-${record.outcome}`}>
          {record.outcome === "dnf" ? "DNF" : "已完成"}
        </strong>
      </header>
      <div className="bld-feedback-groups">
        <CardIssues
          title="联想"
          cards={mnemonicCards}
          issues={issues}
          hoverSettings={hoverSettings}
          mnemonics={mnemonics}
          knowledgeCards={knowledgeCards}
          onAdd={onAddMnemonic
            ? (card) => onAddMnemonic(card.itemKey)
            : undefined}
          onChange={onIssuesChange}
        />
        <CardIssues
          title="公式"
          cards={formulaCards}
          issues={issues}
          onAdd={onAddFormula
            ? (card) => onAddFormula({
                type: card.itemKey.startsWith("corner|") ? "corner" : "edge",
                code: card.displayCode,
              })
            : undefined}
          onChange={onIssuesChange}
        />
      </div>
      {record.outcome === "dnf" ? (
        <div className="bld-feedback-dnf-details">
          <fieldset className="bld-feedback-group">
            <legend>
              <span>补充错误公式</span>
              <small>可选</small>
            </legend>
            <div className="bld-feedback-manual-formula">
              <select
                aria-label="错误公式类型"
                value={manualType}
                onChange={(event) => setManualType(
                  event.currentTarget.value as FormulaType,
                )}
              >
                <option value="edge">棱</option>
                <option value="corner">角</option>
              </select>
              <input
                aria-label="错误公式 code"
                value={manualCode}
                maxLength={2}
                placeholder="两字母 code"
                onChange={(event) => setManualCode(
                  event.currentTarget.value.toUpperCase(),
                )}
              />
              <button
                type="button"
                onClick={() => {
                  try {
                    const parsed = parseBldManualFormulaTrainingCards(
                      manualType,
                      manualCode,
                      record.bld.settings,
                      new Set(formulas.map(formulaKey)),
                    );
                    setManualCards((current) => [
                      ...new Map([...current, ...parsed].map((card) => [card.id, card])).values(),
                    ]);
                    onIssuesChange([
                      ...issues.filter((issue) =>
                        !parsed.some((card) => card.id === issue.cardId)
                      ),
                      ...parsed.map((card) => ({
                        cardId: card.id,
                        feedback: "forgotten" as const,
                      })),
                    ]);
                    setManualCode("");
                    setError(null);
                  } catch (cause) {
                    setError(cause instanceof Error ? cause.message : "code 无效");
                  }
                }}
              >
                加入
              </button>
            </div>
          </fieldset>
        </div>
      ) : null}
      {error ? (
        <p className="bld-feedback-error" role="alert">{error}</p>
      ) : null}
    </section>
  );
}
