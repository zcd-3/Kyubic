import { useEffect, useMemo, useRef, useState } from "react";
import {
  codeToHardCode,
  createFormulaEntry,
  validateImportedFormula,
} from "../bld/bldAlgorithmNotation";
import {
  formulaDisplayCode,
  formulaKey,
  normalizeFormulaEntry,
  type FormulaEntryV1,
  type FormulaExportV1,
  type FormulaType,
} from "../bld/bldLibraryTypes";
import {
  datedJsonFilename,
  downloadJson,
} from "../bld/bldLibraryJson";
import type { BldSettingsV2 } from "../bld/bldTypes";
import {
  getBldLibraryLetters,
  getLibraryCodes,
  LibraryBrowseTable,
  LibraryCompletionProgress,
} from "./LibraryBrowseTable";

export interface FormulaLibraryPrefill {
  type: FormulaType;
  code: string;
}

export function getFormulaCoverageCodes(
  entries: readonly FormulaEntryV1[],
  type: FormulaType,
  settings: BldSettingsV2,
): Set<string> {
  return new Set(
    entries
      .filter((entry) => entry.type === type)
      .map((entry) => formulaDisplayCode(entry, settings))
      .filter((value): value is string => value !== null),
  );
}

export function FormulaLibraryDialog({
  entries,
  settings,
  prefill,
  loadError,
  onSave,
  onImport,
  onCancel,
}: {
  entries: readonly FormulaEntryV1[];
  settings: BldSettingsV2;
  prefill?: FormulaLibraryPrefill;
  loadError?: string | null;
  onSave(entry: FormulaEntryV1, previousKey?: string): Promise<void>;
  onImport(entries: FormulaEntryV1[]): Promise<void>;
  onCancel(): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const algorithmRef = useRef<HTMLTextAreaElement>(null);
  const [type, setType] = useState<FormulaType>(prefill?.type ?? "edge");
  const [code, setCode] = useState(prefill?.code ?? "");
  const [algorithm, setAlgorithm] = useState("");
  const [commutator, setCommutator] = useState("");
  const [editingKey, setEditingKey] = useState<string | undefined>();
  const [queryType, setQueryType] = useState<FormulaType>(
    prefill?.type ?? "edge",
  );
  const [queryCode, setQueryCode] = useState(prefill?.code ?? "");
  const [message, setMessage] = useState<string | null>(loadError ?? null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"manage" | "browse">("manage");
  const [browseType, setBrowseType] = useState<FormulaType>(
    prefill?.type ?? "edge",
  );

  useEffect(() => {
    dialogRef.current?.showModal();
    if (prefill) {
      algorithmRef.current?.focus();
    }
  }, [prefill]);

  const entryByKey = useMemo(
    () => new Map(entries.map((entry) => [formulaKey(entry), entry])),
    [entries],
  );
  const coveredCodes = useMemo(
    () => getFormulaCoverageCodes(entries, browseType, settings),
    [browseType, entries, settings],
  );
  const browseLetters = useMemo(
    () => getBldLibraryLetters(browseType, settings),
    [browseType, settings],
  );
  const browseCodes = useMemo(
    () => getLibraryCodes(browseLetters),
    [browseLetters],
  );
  const completedBrowseCodes = useMemo(
    () => browseCodes.filter((cellCode) => coveredCodes.has(cellCode)).length,
    [browseCodes, coveredCodes],
  );

  const { result, queryMessage } = useMemo(() => {
    if (!queryCode.trim()) {
      return { result: null, queryMessage: null };
    }
    try {
      const hardCode = codeToHardCode(queryType, queryCode, settings);
      const key = formulaKey({
        type: queryType,
        buffer: queryType === "edge"
          ? settings.edgeBuffer
          : settings.cornerBuffer,
        hardCode,
      });
      const found = entryByKey.get(key) ?? null;
      return {
        result: found,
        queryMessage: found ? null : "没有找到该编码的公式",
      };
    } catch (error) {
      return {
        result: null,
        queryMessage: error instanceof Error ? error.message : "查询失败",
      };
    }
  }, [entryByKey, queryCode, queryType, settings]);

  const resetForm = (): void => {
    setType(prefill?.type ?? "edge");
    setCode(prefill?.code ?? "");
    setAlgorithm("");
    setCommutator("");
    setEditingKey(undefined);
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
        (parsed.schema !== "kyubic.bld-formulas" &&
          parsed.schema !== "kyubey.bld-formulas") ||
        parsed.version !== 1 ||
        !Array.isArray(parsed.items)
      ) {
        throw new Error("不是有效的 Kyubic 公式库文件");
      }
      const normalized: FormulaEntryV1[] = [];
      const keys = new Set<string>();
      for (const item of parsed.items) {
        const entry = normalizeFormulaEntry(item);
        if (!entry) {
          throw new Error("导入文件包含无效公式");
        }
        const key = formulaKey(entry);
        if (keys.has(key)) {
          throw new Error("导入文件包含重复公式编码");
        }
        keys.add(key);
        normalized.push(await validateImportedFormula(entry, settings));
      }
      const replacements = normalized.filter((entry) =>
        entryByKey.has(formulaKey(entry))
      ).length;
      if (
        !window.confirm(
          `导入 ${normalized.length} 条公式，其中 ${replacements} 条会替换本地同编码公式。继续吗？`,
        )
      ) {
        return;
      }
      await onImport(normalized);
      setMessage(`已导入 ${normalized.length} 条公式`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法导入公式库");
    } finally {
      setBusy(false);
      if (fileRef.current) {
        fileRef.current.value = "";
      }
    }
  };

  return (
    <dialog
      className={`library-dialog formula-library-dialog ${view === "browse" ? "is-browsing" : ""}`}
      ref={dialogRef}
      aria-labelledby="formula-library-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <header>
        <h2 id="formula-library-title">公式库</h2>
        <div className="library-header-actions">
          {view === "manage" ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) {
                    void importFile(file);
                  }
                }}
              />
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
                导入
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => downloadJson(
                  datedJsonFilename("kyubic-bld-formulas"),
                  {
                    schema: "kyubic.bld-formulas",
                    version: 1,
                    items: [...entries],
                  } satisfies FormulaExportV1,
                )}
              >
                导出
              </button>
              <button
                type="button"
                onClick={() => {
                  setBrowseType(type);
                  setView("browse");
                }}
              >
                浏览
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setView("manage")}>返回</button>
          )}
          <button type="button" className="dialog-close" aria-label="关闭公式库" onClick={onCancel}>
            ×
          </button>
        </div>
      </header>

      {view === "browse" ? (
        <section className="library-browser" aria-labelledby="formula-browse-title">
          <div className="library-browse-toolbar">
            <h3 id="formula-browse-title">公式覆盖状态</h3>
            <div className="library-browse-toolbar-meta">
              <LibraryCompletionProgress
                completed={completedBrowseCodes}
                total={browseCodes.length}
              />
              <label>
                <span>类型</span>
                <select
                  aria-label="浏览公式类型"
                  value={browseType}
                  onChange={(event) =>
                    setBrowseType(event.currentTarget.value as FormulaType)}
                >
                  <option value="edge">棱</option>
                  <option value="corner">角</option>
                </select>
              </label>
            </div>
          </div>
          <LibraryBrowseTable
            label={`${browseType === "edge" ? "棱" : "角"}公式覆盖状态`}
            letters={browseLetters}
            renderCell={(cellCode) => {
              const covered = coveredCodes.has(cellCode);
              const label = `${browseType === "edge" ? "棱" : "角"} ${cellCode} ${covered ? "已有公式" : "暂无公式"}`;
              return (
                <span
                  className="formula-coverage-cell"
                  role="img"
                  aria-label={label}
                >
                  {covered ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="m5 12.5 4.2 4.2L19 7"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : null}
                </span>
              );
            }}
          />
        </section>
      ) : (
      <div className="library-dialog-grid">
        <form
          className="library-editor"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            setMessage(null);
            void createFormulaEntry({
              type,
              code,
              algorithm,
              commutator,
              settings,
            }).then((entry) => onSave(entry, editingKey))
              .then(() => {
                setMessage(editingKey ? "公式已更新" : "公式已新增");
                resetForm();
              })
              .catch((error: unknown) =>
                setMessage(error instanceof Error ? error.message : "无法保存公式")
              )
              .finally(() => setBusy(false));
          }}
        >
          <h3>{editingKey ? "编辑公式" : "新增公式"}</h3>
          <label>
            <span>类型</span>
            <select value={type} onChange={(event) => setType(event.currentTarget.value as FormulaType)}>
              <option value="edge">棱</option>
              <option value="corner">角</option>
            </select>
          </label>
          <label>
            <span>编码</span>
            <input value={code} maxLength={4} spellCheck={false} onChange={(event) => setCode(event.currentTarget.value.toUpperCase())} />
          </label>
          <label>
            <span>公式</span>
            <textarea ref={algorithmRef} value={algorithm} spellCheck={false} onChange={(event) => setAlgorithm(event.currentTarget.value)} />
          </label>
          <label>
            <span>交换子</span>
            <textarea value={commutator} spellCheck={false} onChange={(event) => setCommutator(event.currentTarget.value)} />
          </label>
          <div className="library-form-actions">
            {editingKey ? <button type="button" onClick={resetForm}>取消编辑</button> : null}
            <button type="submit" className="is-primary" disabled={busy}>
              {busy ? "处理中…" : editingKey ? "保存修改" : "确认新增"}
            </button>
          </div>
        </form>

        <section className="library-query">
          <h3>查询公式</h3>
          <div className="library-query-row">
            <select value={queryType} aria-label="查询类型" onChange={(event) => setQueryType(event.currentTarget.value as FormulaType)}>
              <option value="edge">棱</option>
              <option value="corner">角</option>
            </select>
            <input value={queryCode} aria-label="查询编码" maxLength={4} spellCheck={false} onChange={(event) => setQueryCode(event.currentTarget.value.toUpperCase())} />
          </div>
          {queryMessage ? <p className="dialog-error" role="status">{queryMessage}</p> : null}
          {result ? (
            <article className="library-result">
              <strong>{result.type === "edge" ? "棱" : "角"}{formulaDisplayCode(result, settings)}</strong>
              <dl>
                <div><dt>公式</dt><dd>{result.algorithm}</dd></div>
                <div><dt>交换子</dt><dd>{result.commutator}</dd></div>
              </dl>
              <button
                type="button"
                onClick={() => {
                  setType(result.type);
                  setCode(formulaDisplayCode(result, settings) ?? "");
                  setAlgorithm(result.algorithm);
                  setCommutator(result.commutator);
                  setEditingKey(formulaKey(result));
                  algorithmRef.current?.focus();
                }}
              >
                编辑
              </button>
            </article>
          ) : null}
        </section>
      </div>
      )}
      {message ? <p className="dialog-error" role="status">{message}</p> : null}
    </dialog>
  );
}
