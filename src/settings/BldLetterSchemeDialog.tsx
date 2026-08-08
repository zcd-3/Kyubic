import { useEffect, useRef, useState } from "react";
import {
  CORNER_BUFFER_STICKERS,
  EDGE_BUFFER_STICKERS,
  type BldLetterScheme,
  type CornerBufferSticker,
  type EdgeBufferSticker,
} from "../bld/bldTypes";
import {
  getBldLetterColumnError,
  getEditableBldStickers,
} from "./appSettings";

export function BldLetterSchemeDialog({
  letters,
  edgeBuffer,
  cornerBuffer,
  onCancel,
  onSave,
}: {
  letters: BldLetterScheme;
  edgeBuffer: EdgeBufferSticker;
  cornerBuffer: CornerBufferSticker;
  onCancel(): void;
  onSave(letters: BldLetterScheme): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(() => structuredClone(letters));
  const edgeStickers = getEditableBldStickers(
    EDGE_BUFFER_STICKERS,
    edgeBuffer,
  );
  const cornerStickers = getEditableBldStickers(
    CORNER_BUFFER_STICKERS,
    cornerBuffer,
  );
  const edgeError = getBldLetterColumnError(
    draft.edges,
    edgeStickers,
  );
  const cornerError = getBldLetterColumnError(
    draft.corners,
    cornerStickers,
  );
  const changed = JSON.stringify(draft) !== JSON.stringify(letters);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog bld-letter-dialog"
      aria-labelledby="bld-letter-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (changed && !edgeError && !cornerError) {
            onSave(structuredClone(draft));
          }
        }}
      >
        <header>
          <h2 id="bld-letter-title">修改盲拧编码</h2>
          <button
            type="button"
            className="dialog-close"
            aria-label="关闭编码设置"
            onClick={onCancel}
          >
            ×
          </button>
        </header>

        <div className="bld-letter-columns">
          <section>
            <h3>棱</h3>
            {edgeStickers.map((sticker) => (
              <label key={sticker}>
                <span>{sticker}</span>
                <input
                  aria-label={`棱 ${sticker}`}
                  aria-invalid={edgeError !== null}
                  maxLength={1}
                  value={draft.edges[sticker]}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setDraft((current) => ({
                      ...current,
                      edges: {
                        ...current.edges,
                        [sticker]: value,
                      },
                    }));
                  }}
                />
              </label>
            ))}
            {edgeError ? <p className="dialog-error">{edgeError}</p> : null}
          </section>
          <section>
            <h3>角</h3>
            {cornerStickers.map((sticker) => (
              <label key={sticker}>
                <span>{sticker}</span>
                <input
                  aria-label={`角 ${sticker}`}
                  aria-invalid={cornerError !== null}
                  maxLength={1}
                  value={draft.corners[sticker]}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setDraft((current) => ({
                      ...current,
                      corners: {
                        ...current.corners,
                        [sticker]: value,
                      },
                    }));
                  }}
                />
              </label>
            ))}
            {cornerError ? (
              <p className="dialog-error">{cornerError}</p>
            ) : null}
          </section>
        </div>

        <footer>
          <button type="button" onClick={onCancel}>取消</button>
          <button
            type="submit"
            className="is-primary"
            disabled={!changed || edgeError !== null || cornerError !== null}
          >
            保存
          </button>
        </footer>
      </form>
    </dialog>
  );
}
