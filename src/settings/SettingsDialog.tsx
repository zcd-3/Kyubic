import { useEffect, useRef, useState } from "react";
import type { CfopCrossColor } from "../types/records";
import {
  CORNER_BUFFER_STICKERS,
  CUBE_COLORS,
  EDGE_BUFFER_STICKERS,
  type CornerBufferSticker,
  type CubeColor,
  type EdgeBufferSticker,
} from "../bld/bldTypes";
import { validFrontColors } from "../orientation/fixedOrientation";
import type {
  AppSettingsV2,
  BldRecommendedCodeCloseTime,
} from "./appSettings";

const COLOR_LABELS: Record<CfopCrossColor, string> = {
  white: "白色",
  yellow: "黄色",
};

const CUBE_COLOR_LABELS: Record<CubeColor, string> = {
  white: "白色",
  yellow: "黄色",
  green: "绿色",
  blue: "蓝色",
  red: "红色",
  orange: "橙色",
};

export function SettingsDialog({
  settings,
  onCancel,
  onSave,
}: {
  settings: AppSettingsV2;
  onCancel(): void;
  onSave(settings: AppSettingsV2): Promise<void>;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [colors, setColors] = useState<CfopCrossColor[]>(() => [
    ...settings.methods.cfop.crossColors,
  ]);
  const [aiEnabled, setAiEnabled] = useState(
    settings.ai.enabled,
  );
  const [edgeBuffer, setEdgeBuffer] = useState<EdgeBufferSticker>(
    settings.methods.bld.edgeBuffer,
  );
  const [cornerBuffer, setCornerBuffer] =
    useState<CornerBufferSticker>(
      settings.methods.bld.cornerBuffer,
    );
  const [upColor, setUpColor] = useState<CubeColor>(
    settings.methods.bld.orientation.up,
  );
  const [frontColor, setFrontColor] = useState<CubeColor>(
    settings.methods.bld.orientation.front,
  );
  const [recommendedCodeCloseTime, setRecommendedCodeCloseTime] =
    useState<BldRecommendedCodeCloseTime>(
      settings.display.bldRecommendedCodeCloseTime,
    );
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const changed =
    aiEnabled !== settings.ai.enabled ||
    colors.join(",") !== settings.methods.cfop.crossColors.join(",") ||
    edgeBuffer !== settings.methods.bld.edgeBuffer ||
    cornerBuffer !== settings.methods.bld.cornerBuffer ||
    upColor !== settings.methods.bld.orientation.up ||
    frontColor !== settings.methods.bld.orientation.front ||
    recommendedCodeCloseTime !==
      settings.display.bldRecommendedCodeCloseTime;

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
          if (!changed) {
            return;
          }
          if (colors.length === 0) {
            setValidationMessage("CFOP 至少选择一种底色");
            return;
          }
          setSaving(true);
          setValidationMessage(null);
          void onSave({
              version: 2,
              ai: {
                enabled: aiEnabled,
              },
              display: {
                bldRecommendedCodeCloseTime: recommendedCodeCloseTime,
              },
              methods: {
                cfop: {
                  crossColors: [...colors],
                },
                bld: {
                  version: 1,
                  codeScheme: "chichu",
                  edgeBuffer,
                  cornerBuffer,
                  orientation: {
                    up: upColor,
                    front: frontColor,
                  },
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
          <div className="settings-method settings-bld">
            <strong>盲拧</strong>
            <label>
              <span>编码</span>
              <select value="chichu" disabled>
                <option value="chichu">彳亍编码</option>
              </select>
            </label>
            <label>
              <span>棱缓冲块</span>
              <select
                value={edgeBuffer}
                onChange={(event) =>
                  setEdgeBuffer(
                    event.currentTarget.value as EdgeBufferSticker,
                  )
                }
              >
                {EDGE_BUFFER_STICKERS.map((sticker) => (
                  <option key={sticker} value={sticker}>
                    {sticker}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>角缓冲块</span>
              <select
                value={cornerBuffer}
                onChange={(event) =>
                  setCornerBuffer(
                    event.currentTarget.value as CornerBufferSticker,
                  )
                }
              >
                {CORNER_BUFFER_STICKERS.map((sticker) => (
                  <option key={sticker} value={sticker}>
                    {sticker}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>朝上颜色</span>
              <select
                value={upColor}
                onChange={(event) => {
                  const nextUp = event.currentTarget.value as CubeColor;
                  const fronts = validFrontColors(nextUp);
                  setUpColor(nextUp);
                  if (!fronts.includes(frontColor)) {
                    setFrontColor(fronts[0]);
                  }
                }}
              >
                {CUBE_COLORS.map((color) => (
                  <option key={color} value={color}>
                    {CUBE_COLOR_LABELS[color]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>朝前颜色</span>
              <select
                value={frontColor}
                onChange={(event) =>
                  setFrontColor(event.currentTarget.value as CubeColor)
                }
              >
                {validFrontColors(upColor).map((color) => (
                  <option key={color} value={color}>
                    {CUBE_COLOR_LABELS[color]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>推荐code关闭时间</span>
              <select
                value={recommendedCodeCloseTime}
                onChange={(event) =>
                  setRecommendedCodeCloseTime(
                    event.currentTarget
                      .value as BldRecommendedCodeCloseTime,
                  )
                }
              >
                <option value="scramble-complete">打乱完成</option>
                <option value="inspection-complete">结束观察</option>
                <option value="never">不关闭</option>
              </select>
            </label>
          </div>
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
          <button
            type="submit"
            className="is-primary"
            disabled={saving || !changed}
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
