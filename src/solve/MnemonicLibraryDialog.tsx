import { useEffect, useMemo, useRef, useState } from "react";
import {
  normalizeMnemonicCode,
  normalizeMnemonicEntry,
  type MnemonicEntryV1,
  type MnemonicExportV1,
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
import type { BldSettingsV2 } from "../bld/bldTypes";

function wordsFromEntries(
  entries: readonly MnemonicEntryV1[],
): Record<string, string> {
  return Object.fromEntries(entries.map((entry) => [entry.code, entry.word]));
}

export function MnemonicLibraryDialog({
  entries,
  settings,
  prefill,
  loadError,
  onSave,
  onImport,
  onReplace,
  onCancel,
}: {
  entries: readonly MnemonicEntryV1[];
  settings: BldSettingsV2;
  prefill?: string;
  loadError?: string | null;
  onSave(entry: MnemonicEntryV1, previousKey?: string): Promise<void>;
  onImport(entries: MnemonicEntryV1[]): Promise<void>;
  onReplace(entries: MnemonicEntryV1[]): Promise<MnemonicEntryV1[]>;
  onCancel(): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wordRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(prefill ?? "");
  const [word, setWord] = useState("");
  const [editingKey, setEditingKey] = useState<string | undefined>();
  const [queryCode, setQueryCode] = useState(prefill ?? "");
  const [message, setMessage] = useState<string | null>(loadError ?? null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"manage" | "browse">("manage");
  const [browseDraft, setBrowseDraft] = useState<Record<string, string>>({});
  const [browseSnapshot, setBrowseSnapshot] = useState<Record<string, string>>({});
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
    () => [...new Set([
      ...Object.keys(browseDraft),
      ...Object.keys(browseSnapshot),
    ])].some(
      (cellCode) =>
        (browseDraft[cellCode] ?? "") !==
        (browseSnapshot[cellCode] ?? ""),
    ),
    [browseDraft, browseSnapshot],
  );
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
      (cellCode) => (browseDraft[cellCode] ?? "").trim(),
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
    setEditingKey(undefined);
  };

  const confirmDiscard = (): boolean =>
    !browseDirty || window.confirm("放弃尚未保存的联想词修改？");

  const closeDialog = (): void => {
    if (view !== "browse" || confirmDiscard()) {
      onCancel();
    }
  };

  const openBrowse = (): void => {
    const words = wordsFromEntries(entries);
    setBrowseDraft(words);
    setBrowseSnapshot(words);
    setMessage(null);
    setView("browse");
  };

  const saveBrowse = async (): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      const replacements = Object.entries(browseDraft).flatMap(
        ([cellCode, draftWord]) => {
          const nextWord = draftWord.trim();
          if (!nextWord) {
            return [];
          }
          const entry = normalizeMnemonicEntry({
            version: 1,
            code: cellCode,
            word: nextWord,
          });
          if (!entry) {
            throw new Error(`${cellCode} 的联想词无效`);
          }
          return [entry];
        }
      ).sort((left, right) => left.code.localeCompare(right.code));
      const saved = await onReplace(replacements);
      const words = wordsFromEntries(saved);
      setBrowseDraft(words);
      setBrowseSnapshot(words);
      setMessage(`已保存 ${saved.length} 条联想词`);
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
        parsed.version !== 1 ||
        !Array.isArray(parsed.items)
      ) {
        throw new Error("不是有效的 Kyubic 联想词库文件");
      }
      const normalized: MnemonicEntryV1[] = [];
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
              <button type="button" disabled={busy} onClick={() => downloadJson(datedJsonFilename("kyubic-bld-mnemonics"), { schema: "kyubic.bld-mnemonics", version: 1, items: [...entries] } satisfies MnemonicExportV1)}>导出</button>
              <button type="button" onClick={openBrowse}>浏览</button>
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
          <LibraryBrowseTable
            label="联想词一览"
            letters={browseLetters}
            renderCell={(cellCode) => (
              <input
                aria-label={`${cellCode} 联想词`}
                value={browseDraft[cellCode] ?? ""}
                onChange={(event) => {
                  const nextWord = event.currentTarget.value;
                  setBrowseDraft((current) => ({
                    ...current,
                    [cellCode]: nextWord,
                  }));
                }}
              />
            )}
          />
        </section>
      ) : (
      <div className="library-dialog-grid">
        <form className="library-editor" onSubmit={(event) => {
          event.preventDefault();
          const entry = normalizeMnemonicEntry({ version: 1, code, word });
          if (!entry) {
            setMessage("code 必须是两个字母，word 不能为空");
            return;
          }
          setBusy(true);
          setMessage(null);
          void onSave(entry, editingKey).then(() => {
            setMessage(editingKey ? "联想词已更新" : "联想词已新增");
            resetForm();
          }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "无法保存联想词")).finally(() => setBusy(false));
        }}>
          <h3>{editingKey ? "编辑联想词" : "新增联想词"}</h3>
          <label><span>code</span><input value={code} maxLength={4} spellCheck={false} onChange={(event) => setCode(event.currentTarget.value.toUpperCase())} /></label>
          <label><span>word</span><input ref={wordRef} value={word} onChange={(event) => setWord(event.currentTarget.value)} /></label>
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
              <button type="button" onClick={() => { setCode(result.code); setWord(result.word); setEditingKey(result.code); wordRef.current?.focus(); }}>编辑</button>
            </article>
          ) : null}
        </section>
      </div>
      )}
      {message ? <p className="dialog-error" role="status">{message}</p> : null}
    </dialog>
  );
}
