import { useEffect, useRef, useState } from "react";
import { getBldMnemonicPracticeLetters } from "../bld/bldMnemonicPractice";
import type { BldMnemonicPracticeFilter, BldSettings } from "../bld/bldTypes";

export function BldMnemonicPracticeDialog({
  settings,
  selection,
  onCancel,
  onSave,
}: {
  settings: BldSettings;
  selection?: BldMnemonicPracticeFilter;
  onCancel(): void;
  onSave(selection: BldMnemonicPracticeFilter | undefined): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const available = getBldMnemonicPracticeLetters(settings);
  const [enabled, setEnabled] = useState(selection !== undefined);
  const [draft, setDraft] = useState<BldMnemonicPracticeFilter>(() => ({
    edges: available.edges.filter((letter) => !selection || selection.edges.includes(letter)),
    corners: available.corners.filter((letter) => !selection || selection.corners.includes(letter)),
  }));
  const valid = !enabled ||
    (draft.edges.length > 0 && draft.corners.length > 0);
  useEffect(() => { dialogRef.current?.showModal(); }, []);

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog bld-mnemonic-practice-dialog"
      aria-labelledby="bld-mnemonic-practice-title"
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
    >
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        onSave(enabled ? {
          edges: [...draft.edges].sort(), corners: [...draft.corners].sort(),
        } : undefined);
      }}>
        <header>
          <h2 id="bld-mnemonic-practice-title">联想词专项练习</h2>
          <button type="button" className="dialog-close" aria-label="关闭专项练习设置" onClick={onCancel}>×</button>
        </header>
        <label className="settings-toggle analysis-key-pieces-toggle">
          <input
            type="checkbox"
            role="switch"
            checked={enabled}
            onChange={(event) => setEnabled(event.currentTarget.checked)}
          />
          <span className="analysis-switch-track" aria-hidden="true" />
          <span>启用编码头筛选</span>
        </label>
        <p>开启后，棱、角分别筛选每组二字母推荐 code 的首字母，并按当前长度构造等长 code。第二个字母和单字母尾码不限。</p>
        {(["edges", "corners"] as const).map((orbit) => {
          const label = orbit === "edges" ? "棱" : "角";
          return (
            <section key={orbit} aria-label={`${label}编码首字母`}>
              <div className="bld-practice-section-heading">
                <h3>{label}编码 <small>{draft[orbit].length} / {available[orbit].length}</small></h3>
                <button type="button" disabled={!enabled} aria-label={`${label}全选`} onClick={() => setDraft((current) => ({
                  ...current, [orbit]: [...available[orbit]],
                }))}>全选</button>
                <button type="button" disabled={!enabled} aria-label={`${label}全不选`} onClick={() => setDraft((current) => ({
                  ...current, [orbit]: [],
                }))}>全不选</button>
              </div>
              <div className="bld-practice-letter-grid">
                {available[orbit].map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    disabled={!enabled}
                    aria-label={`${label}首字母 ${letter}`}
                    aria-pressed={draft[orbit].includes(letter)}
                    onClick={() => setDraft((current) => ({
                      ...current,
                      [orbit]: current[orbit].includes(letter)
                        ? current[orbit].filter((value) => value !== letter)
                        : [...current[orbit], letter],
                    }))}
                  >{letter}</button>
                ))}
              </div>
            </section>
          );
        })}
        {enabled && !valid ? <p role="alert">棱、角至少各选择一个首字母才能保存。</p> : null}
        <footer>
          <button type="submit" className="is-primary" disabled={!valid}>保存并退出</button>
        </footer>
      </form>
    </dialog>
  );
}
