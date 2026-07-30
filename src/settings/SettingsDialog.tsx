import { useEffect, useRef, useState } from "react";
import type { CfopCrossColor } from "../types/records";
import type { AppSettingsV1 } from "./appSettings";

const COLOR_LABELS: Record<CfopCrossColor, string> = {
  white: "白色",
  yellow: "黄色",
};

export function SettingsDialog({
  settings,
  onCancel,
  onSave,
}: {
  settings: AppSettingsV1;
  onCancel(): void;
  onSave(settings: AppSettingsV1): Promise<void>;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [colors, setColors] = useState<CfopCrossColor[]>(() => [
    ...settings.methods.cfop.crossColors,
  ]);
  const [aiEnabled, setAiEnabled] = useState(
    settings.ai.enabled,
  );
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const toggleColor = (color: CfopCrossColor): void => {
    if (colors.includes(color)) {
      if (colors.length === 1) {
        setValidationMessage("CFOP 至少选择一种底色");
        return;
      }
      setColors((current) => current.filter((item) => item !== color));
    } else {
      setColors((current) =>
        (["white", "yellow"] as const).filter(
          (item) => item === color || current.includes(item),
        ),
      );
    }
    setValidationMessage(null);
  };

  return (
    <dialog
      className="settings-dialog"
      ref={dialogRef}
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (colors.length === 0) {
            setValidationMessage("CFOP 至少选择一种底色");
            return;
          }
          setSaving(true);
          setValidationMessage(null);
          void onSave({
              version: 1,
              ai: {
                enabled: aiEnabled,
              },
              methods: {
                cfop: {
                  crossColors: [...colors],
                },
              },
            })
            .catch((error: unknown) => {
              setSaving(false);
              setValidationMessage(
                error instanceof Error
                  ? error.message
                  : "无法保存设置",
              );
            });
        }}
      >
        <header>
          <h2 id="settings-title">设置</h2>
          <button
            type="button"
            className="dialog-close"
            aria-label="关闭设置"
            onClick={onCancel}
          >
            ×
          </button>
        </header>

        <section>
          <h3>复原模式</h3>
          <div className="settings-method">
            <strong>CFOP</strong>
            <fieldset>
              <legend>底色</legend>
              {(["white", "yellow"] as const).map((color) => (
                <label key={color}>
                  <input
                    type="checkbox"
                    checked={colors.includes(color)}
                    onChange={() => toggleColor(color)}
                  />
                  <span>{COLOR_LABELS[color]}</span>
                </label>
              ))}
            </fieldset>
            {validationMessage ? (
              <p className="dialog-error" role="status">
                {validationMessage}
              </p>
            ) : null}
          </div>
          <button type="button" className="settings-disabled-row" disabled>
            Roux（暂未支持）
          </button>
          <button type="button" className="settings-disabled-row" disabled>
            盲拧（暂未支持）
          </button>
        </section>

        <section>
          <h3>AI</h3>
          <label className="settings-ai-toggle">
            <input
              type="checkbox"
              checked={aiEnabled}
              onChange={(event) =>
                setAiEnabled(event.currentTarget.checked)
              }
            />
            <span>启用 DeepSeek AI 分析</span>
          </label>
          <p>API Key 从本地 .env.local 配置读取</p>
        </section>

        <footer>
          <button type="button" disabled={saving} onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="is-primary" disabled={saving}>
            {saving ? "保存中…" : "保存"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
