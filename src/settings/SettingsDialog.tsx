import { useEffect, useRef, useState } from "react";
import { isDefaultBldLetterScheme } from "../bld/bldEncoder";
import {
  areSameBldPiece,
  CORNER_BUFFER_STICKERS,
  CUBE_COLORS,
  EDGE_BUFFER_STICKERS,
  type BldLetterScheme,
  type CornerBufferSticker,
  type CubeColor,
  type EdgeBufferSticker,
} from "../bld/bldTypes";
import { CUBE_COLOR_LABELS, validFrontColors } from "../orientation/fixedOrientation";
import type { CfopCrossColor } from "../types/records";
import { BldLetterSchemeDialog } from "./BldLetterSchemeDialog";
import { DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT } from "../bld/bldRecommendation";
import {
  DEFAULT_BLD_SETTINGS,
  MANUAL_TIMER_KEYS,
  formatManualTimerKey,
  type AppSettingsV8,
  type BldCodeHoverSettings,
  type BldRecommendedCodeCloseTime,
} from "./appSettings";

const COLOR_LABELS: Record<CfopCrossColor, string> = {
  white: "白色",
  yellow: "黄色",
};

export function SettingsDialog({
  settings,
  bldAdaptiveFormulaWeight = DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT,
  onCancel,
  onSave,
  onExportLocalData,
  onImportLocalData,
  onImported,
}: {
  settings: AppSettingsV8;
  bldAdaptiveFormulaWeight?: number;
  onCancel(): void;
  onSave(
    settings: AppSettingsV8,
    bldAdaptiveFormulaWeight: number,
  ): Promise<void>;
  onExportLocalData?(): Promise<void>;
  onImportLocalData?(value: unknown): Promise<boolean>;
  onImported?(): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [colors, setColors] = useState<CfopCrossColor[]>(() => [
    ...settings.methods.cfop.crossColors,
  ]);
  const [edgeBuffer, setEdgeBuffer] = useState<EdgeBufferSticker>(
    settings.methods.bld.edgeBuffer,
  );
  const [cornerBuffer, setCornerBuffer] =
    useState<CornerBufferSticker>(settings.methods.bld.cornerBuffer);
  const [edgeFloatingPosition, setEdgeFloatingPosition] =
    useState<EdgeBufferSticker>(settings.methods.bld.edgeFloatingPosition);
  const [cornerFloatingPosition, setCornerFloatingPosition] =
    useState<CornerBufferSticker>(
      settings.methods.bld.cornerFloatingPosition,
    );
  const [upColor, setUpColor] = useState<CubeColor>(
    settings.methods.bld.orientation.up,
  );
  const [frontColor, setFrontColor] = useState<CubeColor>(
    settings.methods.bld.orientation.front,
  );
  const [letters, setLetters] = useState<BldLetterScheme>(() =>
    structuredClone(settings.methods.bld.letters),
  );
  const [letterDialogOpen, setLetterDialogOpen] = useState(false);
  const [recommendedCodeCloseTime, setRecommendedCodeCloseTime] =
    useState<BldRecommendedCodeCloseTime>(
      settings.display.bldRecommendedCodeCloseTime,
    );
  const [manualScrambleButton, setManualScrambleButton] = useState(
    settings.display.manualScrambleButton,
  );
  const [gyroFollowEnabled, setGyroFollowEnabled] = useState(
    settings.display.gyroFollowEnabled,
  );
  const [manualTimer, setManualTimer] = useState(settings.manualTimer);
  const [bldCodeHover, setBldCodeHover] = useState(() => ({
    ...settings.display.bldCodeHover,
  }));
  const [adaptiveFormulaWeight, setAdaptiveFormulaWeight] = useState(
    bldAdaptiveFormulaWeight,
  );
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const setHoverOption = (
    key: keyof BldCodeHoverSettings,
    checked: boolean,
  ): void => {
    setBldCodeHover((current) => ({ ...current, [key]: checked }));
  };
  const changed =
    colors.join(",") !== settings.methods.cfop.crossColors.join(",") ||
    edgeBuffer !== settings.methods.bld.edgeBuffer ||
    cornerBuffer !== settings.methods.bld.cornerBuffer ||
    edgeFloatingPosition !== settings.methods.bld.edgeFloatingPosition ||
    cornerFloatingPosition !== settings.methods.bld.cornerFloatingPosition ||
    upColor !== settings.methods.bld.orientation.up ||
    frontColor !== settings.methods.bld.orientation.front ||
    JSON.stringify(letters) !==
      JSON.stringify(settings.methods.bld.letters) ||
    recommendedCodeCloseTime !==
      settings.display.bldRecommendedCodeCloseTime ||
    manualScrambleButton !== settings.display.manualScrambleButton ||
    gyroFollowEnabled !== settings.display.gyroFollowEnabled ||
    manualTimer.enabled !== settings.manualTimer.enabled ||
    manualTimer.key !== settings.manualTimer.key ||
    adaptiveFormulaWeight !== bldAdaptiveFormulaWeight ||
    JSON.stringify(bldCodeHover) !==
      JSON.stringify(settings.display.bldCodeHover);
  const floatingPositionError = areSameBldPiece(
    edgeBuffer,
    edgeFloatingPosition,
  )
    ? "棱叠加位不能与棱缓冲块属于同一个块"
    : areSameBldPiece(cornerBuffer, cornerFloatingPosition)
      ? "角叠加位不能与角缓冲块属于同一个块"
      : null;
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
        if (!letterDialogOpen && !saving && !transferring) {
          onCancel();
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (saving || transferring || !changed) {
            return;
          }
          if (floatingPositionError) {
            return;
          }
          if (
            bldCodeHover.formulaEnabled &&
            !bldCodeHover.showAlgorithm &&
            !bldCodeHover.showCommutator
          ) {
            setValidationMessage("公式悬停至少选择显示公式或交换子");
            return;
          }
          setSaving(true);
          setValidationMessage(null);
          void onSave(
            {
              version: 8,
              manualTimer,
              display: {
                bldRecommendedCodeCloseTime: recommendedCodeCloseTime,
                manualScrambleButton,
                gyroFollowEnabled,
                bldCodeHover: { ...bldCodeHover },
              },
              methods: {
                cfop: { crossColors: [...colors] },
                bld: {
                  version: 3,
                  edgeBuffer,
                  cornerBuffer,
                  edgeFloatingPosition,
                  cornerFloatingPosition,
                  orientation: { up: upColor, front: frontColor },
                  letters: structuredClone(letters),
                },
              },
            },
            adaptiveFormulaWeight,
          ).catch((error: unknown) => {
            setSaving(false);
            setValidationMessage(
              error instanceof Error ? error.message : "无法保存设置",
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
            disabled={saving || transferring}
          >
            ×
          </button>
        </header>

        <section>
          <h3>显示</h3>
          <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={manualScrambleButton}
              onChange={(event) =>
                setManualScrambleButton(event.currentTarget.checked)
              }
            />
            <span className="analysis-switch-track" aria-hidden="true" />
            <span>显示 Manual 打乱按钮</span>
          </label>
          <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={gyroFollowEnabled}
              onChange={(event) =>
                setGyroFollowEnabled(event.currentTarget.checked)
              }
            />
            <span className="analysis-switch-track" aria-hidden="true" />
            <span>陀螺仪跟随与识别</span>
          </label>
        </section>

        <section>
          <h3>计时</h3>
          <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={manualTimer.enabled}
              onChange={(event) =>
                setManualTimer({ ...manualTimer, enabled: event.currentTarget.checked })
              }
            />
            <span className="analysis-switch-track" aria-hidden="true" />
            <span>拍表计时</span>
          </label>
          <label className="settings-timer-key">
            <span>拍表按键</span>
            <select
              value={manualTimer.key}
              disabled={!manualTimer.enabled}
              onChange={(event) =>
                setManualTimer({ ...manualTimer, key: event.currentTarget.value })
              }
            >
              {MANUAL_TIMER_KEYS.map((key) => (
                <option key={key} value={key}>{formatManualTimerKey(key)}</option>
              ))}
            </select>
          </label>
          {manualTimer.enabled ? <p>长按到数字变绿后松开，再按同一个键停表。</p> : null}
        </section>

        <section>
          <h3>本地数据</h3>
          <p>迁移当前资料、Adaptive 状态和第 1–5 组历史记录。</p>
          <div className="settings-data-actions">
            <button
              type="button"
              disabled={saving || transferring || !onExportLocalData}
              onClick={() => {
                setTransferring(true);
                setValidationMessage(null);
                void onExportLocalData?.().catch((error: unknown) => {
                  setValidationMessage(
                    error instanceof Error ? error.message : "无法导出备份",
                  );
                }).finally(() => setTransferring(false));
              }}
            >
              导出备份
            </button>
            <button
              type="button"
              disabled={saving || transferring || !onImportLocalData}
              onClick={() => importInputRef.current?.click()}
            >
              导入备份
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = "";
                if (!file || !onImportLocalData) {
                  return;
                }
                setTransferring(true);
                setValidationMessage(null);
                void file.text().then((text) => {
                  let value: unknown;
                  try {
                    value = JSON.parse(text) as unknown;
                  } catch {
                    throw new Error("备份文件不是有效 JSON");
                  }
                  return onImportLocalData(value);
                }).then((imported) => {
                  if (imported) {
                    onImported?.();
                  }
                }).catch((error: unknown) => {
                  setValidationMessage(
                    error instanceof Error ? error.message : "无法导入备份",
                  );
                }).finally(() => setTransferring(false));
              }}
            />
          </div>
        </section>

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
          </div>
          <div className="settings-method">
            <strong>Roux（桥式）</strong>
            <span>自动识别全部桥色</span>
          </div>
          <div className="settings-method settings-bld">
            <strong>盲拧</strong>
            <div className="settings-bld-code-row">
              <span>编码</span>
              <span>
                {isDefaultBldLetterScheme(letters)
                  ? "彳亍编码(默认)"
                  : "自定义"}
              </span>
              <button
                type="button"
                onClick={() => setLetterDialogOpen(true)}
              >
                修改
              </button>
              <button
                type="button"
                disabled={isDefaultBldLetterScheme(letters)}
                onClick={() => {
                  if (window.confirm("确定要重置为默认彳亍编码吗？")) {
                    setLetters(
                      structuredClone(DEFAULT_BLD_SETTINGS.letters),
                    );
                  }
                }}
              >
                重置
              </button>
            </div>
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
                  <option key={sticker} value={sticker}>{sticker}</option>
                ))}
              </select>
            </label>
            <label>
              <span>棱叠加位</span>
              <select
                value={edgeFloatingPosition}
                onChange={(event) =>
                  setEdgeFloatingPosition(
                    event.currentTarget.value as EdgeBufferSticker,
                  )
                }
              >
                {EDGE_BUFFER_STICKERS.map((sticker) => (
                  <option key={sticker} value={sticker}>{sticker}</option>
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
                  <option key={sticker} value={sticker}>{sticker}</option>
                ))}
              </select>
            </label>
            <label>
              <span>角叠加位</span>
              <select
                value={cornerFloatingPosition}
                onChange={(event) =>
                  setCornerFloatingPosition(
                    event.currentTarget.value as CornerBufferSticker,
                  )
                }
              >
                {CORNER_BUFFER_STICKERS.map((sticker) => (
                  <option key={sticker} value={sticker}>{sticker}</option>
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
              <span>推荐 code 关闭时间</span>
              <select
                value={recommendedCodeCloseTime}
                onChange={(event) =>
                  setRecommendedCodeCloseTime(
                    event.currentTarget.value as BldRecommendedCodeCloseTime,
                  )
                }
              >
                <option value="scramble-complete">打乱完成</option>
                <option value="inspection-complete">结束观察</option>
                <option value="never">不关闭</option>
              </select>
            </label>
            <fieldset className="settings-adaptive-weight">
              <legend>Adaptive 权重</legend>
              <div>
                <span>公式 {adaptiveFormulaWeight}%</span>
                <span>联想词 {100 - adaptiveFormulaWeight}%</span>
              </div>
              <input
                type="range"
                aria-label="Adaptive 公式权重"
                min="0"
                max="100"
                step="5"
                value={adaptiveFormulaWeight}
                onChange={(event) =>
                  setAdaptiveFormulaWeight(Number(event.currentTarget.value))
                }
              />
            </fieldset>
            <fieldset className="settings-bld-hover">
              <legend>悬停显示</legend>
              <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
                <input
                  type="checkbox"
                  role="switch"
                  checked={bldCodeHover.mnemonicEnabled}
                  onChange={(event) =>
                    setHoverOption(
                      "mnemonicEnabled",
                      event.currentTarget.checked,
                    )}
                />
                <span className="analysis-switch-track" aria-hidden="true" />
                <span>联想词悬停显示</span>
              </label>
              <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
                <input
                  type="checkbox"
                  role="switch"
                  checked={bldCodeHover.formulaEnabled}
                  onChange={(event) =>
                    setHoverOption(
                      "formulaEnabled",
                      event.currentTarget.checked,
                    )}
                />
                <span className="analysis-switch-track" aria-hidden="true" />
                <span>公式悬停显示</span>
              </label>
              <div className="settings-bld-hover-children">
                <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={!bldCodeHover.formulaEnabled}
                    checked={bldCodeHover.showAlgorithm}
                    onChange={(event) =>
                      setHoverOption(
                        "showAlgorithm",
                        event.currentTarget.checked,
                      )}
                  />
                  <span className="analysis-switch-track" aria-hidden="true" />
                  <span>显示公式</span>
                </label>
                <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={!bldCodeHover.formulaEnabled}
                    checked={bldCodeHover.showCommutator}
                    onChange={(event) =>
                      setHoverOption(
                        "showCommutator",
                        event.currentTarget.checked,
                      )}
                  />
                  <span className="analysis-switch-track" aria-hidden="true" />
                  <span>显示交换子</span>
                </label>
              </div>
              <label className="settings-toggle settings-toggle-row analysis-key-pieces-toggle">
                <input
                  type="checkbox"
                  role="switch"
                  checked={bldCodeHover.showFamiliarity}
                  onChange={(event) =>
                    setHoverOption(
                      "showFamiliarity",
                      event.currentTarget.checked,
                    )}
                />
                <span className="analysis-switch-track" aria-hidden="true" />
                <span>显示熟悉度</span>
              </label>
            </fieldset>
          </div>
          {floatingPositionError ? (
            <p className="dialog-error" role="status">
              {floatingPositionError}
            </p>
          ) : null}
          {validationMessage ? (
            <p className="dialog-error" role="status">
              {validationMessage}
            </p>
          ) : null}
        </section>

        <footer>
          <button
            type="button"
            disabled={saving || transferring}
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="submit"
            className="is-primary"
            disabled={
              saving || transferring || !changed || Boolean(floatingPositionError)
            }
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </footer>
      </form>

      {letterDialogOpen ? (
        <BldLetterSchemeDialog
          letters={letters}
          edgeBuffer={edgeBuffer}
          cornerBuffer={cornerBuffer}
          onCancel={() => setLetterDialogOpen(false)}
          onSave={(next) => {
            setLetters(next);
            setLetterDialogOpen(false);
          }}
        />
      ) : null}
    </dialog>
  );
}
