import { useEffect, useMemo, useRef, useState } from "react";
import type { BldKnowledgeCardV1 } from "../bld/bldMemory";
import type { BldSettings } from "../bld/bldTypes";

function cardLabel(card: BldKnowledgeCardV1, settings: BldSettings): string {
  if (card.itemType === "mnemonic") {
    return card.itemKey;
  }
  const [type, buffer, first, second] = card.itemKey.split("|");
  if (
    (type !== "edge" && type !== "corner") ||
    !buffer || !first || !second
  ) {
    return card.itemKey;
  }
  const currentBuffer = type === "edge"
    ? settings.edgeBuffer
    : settings.cornerBuffer;
  const letters: Readonly<Record<string, string>> = type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  const code = buffer === currentBuffer && letters[first] && letters[second]
    ? `${letters[first]}${letters[second]}`
    : `${first} ${second}`;
  return `${type === "edge" ? "棱" : "角"} ${code}`;
}

function formatTime(value: number | null): string {
  return value === null
    ? "尚未练习"
    : new Intl.DateTimeFormat("zh-CN", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(value);
}

export function BldKnowledgeCardBrowserDialog({
  cards,
  settings,
  onCancel,
}: {
  cards: readonly BldKnowledgeCardV1[];
  settings: BldSettings;
  onCancel(): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<"formula" | "mnemonic">("formula");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const rows = useMemo(() => {
    const normalizedQuery = query.trim().toUpperCase();
    return cards
      .map((card) => ({ card, label: cardLabel(card, settings) }))
      .filter(({ card, label }) =>
        card.itemType === type &&
        (!normalizedQuery ||
          label.toUpperCase().includes(normalizedQuery) ||
          card.itemKey.toUpperCase().includes(normalizedQuery))
      )
      .sort((left, right) =>
        left.card.familiarity - right.card.familiarity ||
        left.label.localeCompare(right.label)
      );
  }, [cards, query, settings, type]);
  const selected = selectedId
    ? cards.find((card) => card.id === selectedId) ?? null
    : null;
  const selectedLabel = selected ? cardLabel(selected, settings) : "";

  return (
    <dialog
      className="library-dialog knowledge-card-dialog"
      ref={dialogRef}
      aria-labelledby="knowledge-card-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <header>
        <h2 id="knowledge-card-title">记忆状态</h2>
        <button
          type="button"
          className="dialog-close"
          aria-label="关闭记忆状态"
          onClick={onCancel}
        >
          ×
        </button>
      </header>
      <section className="knowledge-card-browser">
        <div className="knowledge-card-toolbar">
          <span>共 {rows.length} 张卡片</span>
          <select
            aria-label="卡片类型"
            value={type}
            onChange={(event) => {
              setType(event.currentTarget.value as typeof type);
              setSelectedId(null);
            }}
          >
            <option value="formula">公式</option>
            <option value="mnemonic">联想词</option>
          </select>
          <input
            type="search"
            aria-label="搜索卡片"
            placeholder="搜索 code 或卡片标识"
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setSelectedId(null);
            }}
          />
        </div>
        {selected ? (
          <article className="knowledge-card-details" aria-live="polite">
            <header>
              <div>
                <small>
                  {selected.itemType === "formula" ? "公式" : "联想词"}
                </small>
                <h3>{selectedLabel}</h3>
              </div>
              <button
                type="button"
                aria-label="关闭卡片详情"
                onClick={() => setSelectedId(null)}
              >
                ×
              </button>
            </header>
            <dl>
              <div>
                <dt>熟悉度</dt>
                <dd>{Math.round(selected.familiarity * 100)}%</dd>
              </div>
              <div>
                <dt>练习次数</dt>
                <dd>{selected.exposureCount}</dd>
              </div>
              <div>
                <dt>问题次数</dt>
                <dd>{selected.issueCount}</dd>
              </div>
              <div>
                <dt>最近练习</dt>
                <dd>{formatTime(selected.lastSeenAt)}</dd>
              </div>
              <div>
                <dt>最近问题</dt>
                <dd>{formatTime(selected.lastIssueAt)}</dd>
              </div>
            </dl>
            <p><span>卡片标识</span><code>{selected.itemKey}</code></p>
          </article>
        ) : null}
        {rows.length === 0 ? (
          <p className="knowledge-card-empty">
            {cards.length === 0
              ? "还没有记忆记录；完成一次盲拧复盘后会在这里生成卡片。"
              : "没有匹配的卡片。"}
          </p>
        ) : (
          <div className="knowledge-card-grid">
            {rows.map(({ card, label }) => {
              const familiarity = Math.round(card.familiarity * 100);
              return (
                <button
                  key={card.id}
                  type="button"
                  className="knowledge-card-tile"
                  aria-label={`${label}，熟悉度 ${familiarity}%，查看详情`}
                  aria-pressed={selectedId === card.id}
                  onClick={() => setSelectedId(card.id)}
                >
                  <span
                    className="knowledge-card-fill"
                    style={{ height: `${familiarity}%` }}
                    aria-hidden="true"
                  />
                  <strong>{label}</strong>
                  <span>{familiarity}%</span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </dialog>
  );
}
