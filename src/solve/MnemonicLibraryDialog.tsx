import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatPinyin,
  normalizeInitialPronunciation,
  normalizeMnemonicCode,
  normalizeMnemonicEntry,
  type InitialPronunciation,
  type MnemonicEntryV2,
  type MnemonicExportV2,
  type MnemonicTone,
} from "../bld/bldLibraryTypes";
import {
  datedJsonFilename,
  downloadJson,
} from "../bld/bldLibraryJson";
import {
  getBldLibraryLetters,
  getLibraryCodes,
  LibraryBrowseTable,
  LibraryCompletionProgress,
} from "./LibraryBrowseTable";
import type { BldSettings } from "../bld/bldTypes";

type ToneDraft = "" | MnemonicTone;

interface MnemonicDraft {
  word: string;
  pinyin: string;
  tone: ToneDraft;
}

function draftsFromEntries(
  entries: readonly MnemonicEntryV2[],
): Record<string, MnemonicDraft> {
  return Object.fromEntries(entries.map((entry) => [entry.code, {
    word: entry.word,
    pinyin: entry.initialPronunciation?.pinyin ?? "",
    tone: entry.initialPronunciation?.tone ?? "",
  }]));
}

export function countMnemonicUpdates(
  previous: Readonly<Record<string, MnemonicDraft>>,
  next: Readonly<Record<string, MnemonicDraft>>,
): number {
  return [...new Set([
    ...Object.keys(previous),
    ...Object.keys(next),
  ])].filter((cellCode) =>
    JSON.stringify(previous[cellCode] ?? null) !==
    JSON.stringify(next[cellCode] ?? null)
  ).length;
}

export function MnemonicLibraryDialog({
  entries,
  settings,
  prefill,
  initialView = "manage",
  loadError,
  onSave,
  onImport,
  onReplace,
  onCancel,
}: {
  entries: readonly MnemonicEntryV2[];
  settings: BldSettings;
  prefill?: string;
  initialView?: "manage" | "browse";
  loadError?: string | null;
  onSave(entry: MnemonicEntryV2, previousKey?: string): Promise<void>;
  onImport(entries: MnemonicEntryV2[]): Promise<void>;
  onReplace(entries: MnemonicEntryV2[]): Promise<MnemonicEntryV2[]>;
  onCancel(): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wordRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(prefill ?? "");
  const [word, setWord] = useState("");
  const [pinyin, setPinyin] = useState("");
  const [tone, setTone] = useState<ToneDraft>("");
  const [editingKey, setEditingKey] = useState<string | undefined>();
  const [queryCode, setQueryCode] = useState(prefill ?? "");
  const [message, setMessage] = useState<string | null>(loadError ?? null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"manage" | "browse">(initialView);
  const [browseDraft, setBrowseDraft] = useState<Record<string, MnemonicDraft>>(
    () => draftsFromEntries(entries),
  );
  const [browseSnapshot, setBrowseSnapshot] = useState<Record<string, MnemonicDraft>>(
    () => draftsFromEntries(entries),
  );
  const entryByCode = useMemo(
    () => new Map(entries.map((entry) => [entry.code, entry])),
    [entries],
  );
  const result = useMemo(
    () => entryByCode.get(normalizeMnemonicCode(queryCode)) ?? null,
    [entryByCode, queryCode],
  );
  const queryMessage = queryCode.trim() && !result
    ? "没有找到该 code 的联想词"
    : null;
  const browseDirty = useMemo(
    () => countMnemonicUpdates(browseSnapshot, browseDraft) > 0,
    [browseDraft, browseSnapshot],
  );
  const duplicatePronunciations = useMemo(() => {
    const groups = new Map<string, {
      pronunciation: InitialPronunciation;
      codes: string[];
    }>();
    for (const [cellCode, draft] of Object.entries(browseDraft)) {
      const pronunciation = normalizeInitialPronunciation(draft);
      if (!pronunciation) continue;
      const key = `${pronunciation.pinyin}|${pronunciation.tone}`;
      const group = groups.get(key);
      if (group) {
        group.codes.push(cellCode);
      } else {
        groups.set(key, { pronunciation, codes: [cellCode] });
      }
    }
    return [...groups.values()]
      .filter((group) => group.codes.length > 1)
      .sort((left, right) =>
        left.pronunciation.pinyin.localeCompare(right.pronunciation.pinyin) ||
        left.pronunciation.tone - right.pronunciation.tone
      );
  }, [browseDraft]);
  const browseLetters = useMemo(
    () => getBldLibraryLetters("edge", settings),
    [settings],
  );
  const browseCodes = useMemo(
    () => getLibraryCodes(browseLetters),
    [browseLetters],
  );
  const completedBrowseCodes = useMemo(
    () => browseCodes.filter(
      (cellCode) => (browseDraft[cellCode]?.word ?? "").trim(),
    ).length,
    [browseCodes, browseDraft],
  );

  useEffect(() => {
    dialogRef.current?.showModal();
    if (prefill) {
      wordRef.current?.focus();
    }
  }, [prefill]);

  const resetForm = (): void => {
    setCode(prefill ?? "");
    setWord("");
    setPinyin("");
    setTone("");
    setEditingKey(undefined);
  };

  const confirmDiscard = (): boolean =>
    !browseDirty || window.confirm("放弃尚未保存的联想词修改？");

  const closeDialog = (): void => {
    if (view !== "browse" || confirmDiscard()) {
      onCancel();
    }
  };

  const updateBrowseDraft = (
    cellCode: string,
    patch: Partial<MnemonicDraft>,
  ): void => {
    setBrowseDraft((current) => ({
      ...current,
      [cellCode]: {
        word: current[cellCode]?.word ?? "",
        pinyin: current[cellCode]?.pinyin ?? "",
        tone: current[cellCode]?.tone ?? "",
        ...patch,
      },
    }));
  };

  const saveBrowse = async (): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      const replacements = Object.entries(browseDraft).flatMap(
        ([cellCode, draft]) => {
          const nextWord = draft.word.trim();
          const hasPinyin = Boolean(draft.pinyin.trim());
          const hasTone = draft.tone !== "";
          if (!nextWord) {
            if (
              (hasPinyin || hasTone) &&
              !browseSnapshot[cellCode]?.word.trim()
            ) {
              throw new Error(`${cellCode} 有读音但没有联想词`);
            }
            return [];
          }
          const legacyWithoutPronunciation = Boolean(
            browseSnapshot[cellCode]?.word.trim() &&
            !browseSnapshot[cellCode]?.pinyin &&
            browseSnapshot[cellCode]?.tone === "",
          );
          if (!hasPinyin && !hasTone && !legacyWithoutPronunciation) {
            throw new Error(`${cellCode} 必须填写首字拼音和声调`);
          }
          if (hasPinyin !== hasTone) {
            throw new Error(`${cellCode} 的首字拼音和声调必须同时填写`);
          }
          const entry = normalizeMnemonicEntry({
            version: 2,
            code: cellCode,
            word: nextWord,
            ...(hasPinyin && hasTone
              ? {
                  initialPronunciation: {
                    pinyin: draft.pinyin,
                    tone: draft.tone,
                  },
                }
              : {}),
          });
          if (!entry) {
            throw new Error(`${cellCode} 的联想词或首字读音无效`);
          }
          return [entry];
        }
      ).sort((left, right) => left.code.localeCompare(right.code));
      const saved = await onReplace(replacements);
      const drafts = draftsFromEntries(saved);
      const updatedCount = countMnemonicUpdates(browseSnapshot, drafts);
      setBrowseDraft(drafts);
      setBrowseSnapshot(drafts);
      window.alert(`已更新 ${updatedCount} 项内容`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法保存联想词库");
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (file: File): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      const parsed = JSON.parse(await file.text()) as {
        schema?: unknown;
        version?: unknown;
        items?: unknown;
      };
      if (
        (parsed.schema !== "kyubic.bld-mnemonics" &&
          parsed.schema !== "kyubey.bld-mnemonics") ||
        (parsed.version !== 1 && parsed.version !== 2) ||
        !Array.isArray(parsed.items)
      ) {
        throw new Error("不是有效的 Kyubic 联想词库文件");
      }
      const normalized: MnemonicEntryV2[] = [];
      const keys = new Set<string>();
      for (const item of parsed.items) {
        const entry = normalizeMnemonicEntry(item);
        if (!entry) {
          throw new Error("导入文件包含无效联想词");
        }
        if (keys.has(entry.code)) {
          throw new Error("导入文件包含重复 code");
        }
        keys.add(entry.code);
        normalized.push(entry);
      }
      const replacements = normalized.filter((entry) =>
        entryByCode.has(entry.code)
      ).length;
      if (
        !window.confirm(
          `导入 ${normalized.length} 条联想词，其中 ${replacements} 条会替换本地同 code 联想词。继续吗？`,
        )
      ) {
        return;
      }
      await onImport(normalized);
      setMessage(`已导入 ${normalized.length} 条联想词`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法导入联想词库");
    } finally {
      setBusy(false);
      if (fileRef.current) {
        fileRef.current.value = "";
      }
    }
  };

  const submitEntry = async (): Promise<void> => {
    const hasPinyin = Boolean(pinyin.trim());
    const hasTone = tone !== "";
    const existingMayStayEmpty = Boolean(
      editingKey && !entryByCode.get(editingKey)?.initialPronunciation,
    );
    if (!hasPinyin && !hasTone && !existingMayStayEmpty) {
      setMessage("新增联想词必须填写首字拼音和声调");
      return;
    }
    if (hasPinyin !== hasTone) {
      setMessage("首字拼音和声调必须同时填写");
      return;
    }
    const pronunciation = hasPinyin && hasTone
      ? normalizeInitialPronunciation({ pinyin, tone })
      : null;
    if (hasPinyin && !pronunciation) {
      setMessage("首字拼音只能包含英文字母，声调必须为 1–4");
      return;
    }
    const entry = normalizeMnemonicEntry({
      version: 2,
      code,
      word,
      ...(pronunciation ? { initialPronunciation: pronunciation } : {}),
    });
    if (!entry) {
      setMessage("code 必须是两个字母，word 不能为空");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await onSave(entry, editingKey);
      setMessage(editingKey ? "联想词已更新" : "联想词已新增");
      resetForm();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法保存联想词");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      className={`library-dialog mnemonic-library-dialog ${view === "browse" ? "is-browsing" : ""}`}
      ref={dialogRef}
      aria-labelledby="mnemonic-library-title"
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
    >
      <header>
        <h2 id="mnemonic-library-title">联想词库</h2>
        <div className="library-header-actions">
          {view === "manage" ? (
            <>
              <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void importFile(file); }} />
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>导入</button>
              <button type="button" disabled={busy} onClick={() => downloadJson(datedJsonFilename("kyubic-bld-mnemonics"), { schema: "kyubic.bld-mnemonics", version: 2, items: [...entries] } satisfies MnemonicExportV2)}>导出</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => { if (confirmDiscard()) setView("manage"); }}>返回</button>
              <button
                type="button"
                className="is-primary"
                disabled={!browseDirty || busy}
                onClick={() => void saveBrowse()}
              >
                {busy ? "保存中…" : "保存"}
              </button>
            </>
          )}
          <button type="button" className="dialog-close" aria-label="关闭联想词库" onClick={closeDialog}>×</button>
        </div>
      </header>

      {view === "browse" ? (
        <section className="library-browser" aria-labelledby="mnemonic-browse-title">
          <div className="library-browse-toolbar">
            <h3 id="mnemonic-browse-title">联想词一览</h3>
            <div className="library-browse-toolbar-meta">
              <LibraryCompletionProgress
                completed={completedBrowseCodes}
                total={browseCodes.length}
              />
              <span>{browseDirty ? "有未保存修改" : "所有修改已保存"}</span>
            </div>
          </div>
          <section className="mnemonic-browse-section">
            <h4>联想词</h4>
            <LibraryBrowseTable
              label="联想词"
              letters={browseLetters}
              stickyHeader
              renderCell={(cellCode) => (
                <input
                  aria-label={`${cellCode} 联想词`}
                  value={browseDraft[cellCode]?.word ?? ""}
                  onChange={(event) => updateBrowseDraft(
                    cellCode,
                    { word: event.currentTarget.value },
                  )}
                />
              )}
            />
          </section>
          <section className="mnemonic-browse-section pronunciation-browser">
            <h4>首字读音</h4>
            <LibraryBrowseTable
              label="首字读音"
              letters={browseLetters}
              stickyHeader
              renderCell={(cellCode) => {
                const draft = browseDraft[cellCode] ?? {
                  word: "",
                  pinyin: "",
                  tone: "",
                };
                return (
                  <div className="mnemonic-pronunciation-cell">
                    <input
                      aria-label={`${cellCode} 首字拼音`}
                      value={draft.pinyin}
                      spellCheck={false}
                      onChange={(event) => updateBrowseDraft(
                        cellCode,
                        { pinyin: event.currentTarget.value },
                      )}
                    />
                    <select
                      aria-label={`${cellCode} 声调`}
                      value={draft.tone}
                      onChange={(event) => updateBrowseDraft(
                        cellCode,
                        {
                          tone: event.currentTarget.value
                            ? Number(event.currentTarget.value) as MnemonicTone
                            : "",
                        },
                      )}
                    >
                      <option value="" aria-label="未设置" />
                      {[1, 2, 3, 4].map((value) => (
                        <option key={value} value={value}>{value}</option>
                      ))}
                    </select>
                  </div>
                );
              }}
            />
            <section
              className="mnemonic-pronunciation-duplicates"
              aria-label="首字读音重复反馈"
              aria-live="polite"
            >
              <h5>首字读音重复反馈</h5>
              {duplicatePronunciations.length ? (
                <ul>
                  {duplicatePronunciations.map(({ pronunciation, codes }) => (
                    <li key={`${pronunciation.pinyin}|${pronunciation.tone}`}>
                      <strong>
                        {formatPinyin(pronunciation.pinyin, pronunciation.tone)}
                        （{pronunciation.tone}声）
                      </strong>
                      ：{[...codes].sort().join("、")}
                    </li>
                  ))}
                </ul>
              ) : <p>暂无拼音和声调均相同的重复格子</p>}
            </section>
          </section>
        </section>
      ) : (
      <div className="library-dialog-grid">
        <form className="library-editor" onSubmit={(event) => {
          event.preventDefault();
          void submitEntry();
        }}>
          <h3>{editingKey ? "编辑联想词" : "新增联想词"}</h3>
          <label><span>code</span><input value={code} maxLength={4} spellCheck={false} onChange={(event) => setCode(event.currentTarget.value.toUpperCase())} /></label>
          <label><span>word</span><input ref={wordRef} value={word} onChange={(event) => setWord(event.currentTarget.value)} /></label>
          <label><span>首字拼音</span><input value={pinyin} spellCheck={false} onChange={(event) => setPinyin(event.currentTarget.value)} /></label>
          <label>
            <span>声调</span>
            <select
              value={tone}
              onChange={(event) => setTone(
                event.currentTarget.value
                  ? Number(event.currentTarget.value) as MnemonicTone
                  : "",
              )}
            >
              <option value="">请选择</option>
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          {pinyin && tone && normalizeInitialPronunciation({ pinyin, tone }) ? (
            <p className="mnemonic-pronunciation-preview" aria-hidden="true">
              {formatPinyin(pinyin, tone)}
            </p>
          ) : null}
          <div className="library-form-actions">
            {editingKey ? <button type="button" onClick={resetForm}>取消编辑</button> : null}
            <button type="submit" className="is-primary" disabled={busy}>{busy ? "处理中…" : editingKey ? "保存修改" : "确认新增"}</button>
          </div>
        </form>

        <section className="library-query">
          <h3>查询联想词</h3>
          <div className="library-query-row">
            <input value={queryCode} aria-label="查询 code" maxLength={4} spellCheck={false} onChange={(event) => setQueryCode(event.currentTarget.value.toUpperCase())} />
          </div>
          {queryMessage ? <p className="dialog-error" role="status">{queryMessage}</p> : null}
          {result ? (
            <article className="library-result">
              <strong>{result.code}</strong><p>{result.word}</p>
              <p>
                {result.initialPronunciation
                  ? formatPinyin(
                      result.initialPronunciation.pinyin,
                      result.initialPronunciation.tone,
                    )
                  : "未填写"}
              </p>
              <button type="button" onClick={() => {
                setCode(result.code);
                setWord(result.word);
                setPinyin(result.initialPronunciation?.pinyin ?? "");
                setTone(result.initialPronunciation?.tone ?? "");
                setEditingKey(result.code);
                wordRef.current?.focus();
              }}>编辑</button>
            </article>
          ) : null}
        </section>
      </div>
      )}
      {message ? <p className="dialog-error" role="status">{message}</p> : null}
    </dialog>
  );
}
