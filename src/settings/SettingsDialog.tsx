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
import { validFrontColors } from "../orientation/fixedOrientation";
import type { CfopCrossColor } from "../types/records";
import { BldLetterSchemeDialog } from "./BldLetterSchemeDialog";
import {
  DEFAULT_BLD_SETTINGS,
  type AppSettingsV6,
  type BldCodeHoverSettings,
  type BldRecommendedCodeCloseTime,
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
  settings: AppSettingsV6;
  onCancel(): void;
  onSave(settings: AppSettingsV6): Promise<void>;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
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
  const [bldCodeHover, setBldCodeHover] = useState(() => ({
    ...settings.display.bldCodeHover,
  }));
  const [formulaRecommendationEnabled, setFormulaRecommendationEnabled] =
    useState(settings.learning.bldRecommendation.formulaEnabled);
  const [mnemonicRecommendationEnabled, setMnemonicRecommendationEnabled] =
    useState(settings.learning.bldRecommendation.mnemonicEnabled);
  const [requestRetentionPercent, setRequestRetentionPercent] = useState(
    settings.learning.fsrs.requestRetention * 100,
  );
  const [maximumIntervalDays, setMaximumIntervalDays] = useState(
    settings.learning.fsrs.maximumIntervalDays,
  );
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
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
    JSON.stringify(bldCodeHover) !==
      JSON.stringify(settings.display.bldCodeHover) ||
    formulaRecommendationEnabled !==
      settings.learning.bldRecommendation.formulaEnabled ||
    mnemonicRecommendationEnabled !==
      settings.learning.bldRecommendation.mnemonicEnabled ||
    requestRetentionPercent !==
      settings.learning.fsrs.requestRetention * 100 ||
    maximumIntervalDays !== settings.learning.fsrs.maximumIntervalDays;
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
        if (!letterDialogOpen) {
          onCancel();
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!changed) {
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
          if (
            !Number.isInteger(requestRetentionPercent) ||
            requestRetentionPercent < 70 ||
            requestRetentionPercent > 99 ||
            !Number.isInteger(maximumIntervalDays) ||
            maximumIntervalDays < 1 ||
            maximumIntervalDays > 36500
          ) {
            setValidationMessage(
              "FSRS 目标记忆率需为 70–99%，最大间隔需为 1–36500 天",
            );
            return;
          }
          setSaving(true);
          setValidationMessage(null);
          void onSave({
            version: 6,
            display: {
              bldRecommendedCodeCloseTime: recommendedCodeCloseTime,
              manualScrambleButton,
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
            learning: {
              fsrs: {
                requestRetention: requestRetentionPercent / 100,
                maximumIntervalDays,
              },
              bldRecommendation: {
                formulaEnabled: formulaRecommendationEnabled,
                mnemonicEnabled: mnemonicRecommendationEnabled,
              },
            },
          }).catch((error: unknown) => {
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
          >
            ×
          </button>
        </header>

        <section>
          <h3>显示</h3>
          <label className="settings-toggle">
            <input
              type="checkbox"
              checked={manualScrambleButton}
              onChange={(event) =>
                setManualScrambleButton(event.currentTarget.checked)
              }
            />
            <span>显示 Manual 打乱按钮</span>
          </label>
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
          <button type="button" className="settings-disabled-row" disabled>
            Roux（暂未支持）
          </button>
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
            <fieldset className="settings-bld-hover">
              <legend>悬停显示</legend>
              <label>
                <input
                  type="checkbox"
                  checked={bldCodeHover.mnemonicEnabled}
                  onChange={(event) =>
                    setHoverOption(
                      "mnemonicEnabled",
                      event.currentTarget.checked,
                    )}
                />
                <span>联想词悬停显示</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={bldCodeHover.formulaEnabled}
                  onChange={(event) =>
                    setHoverOption(
                      "formulaEnabled",
                      event.currentTarget.checked,
                    )}
                />
                <span>公式悬停显示</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={bldCodeHover.showFamiliarity}
                  onChange={(event) =>
                    setHoverOption(
                      "showFamiliarity",
                      event.currentTarget.checked,
                    )}
                />
                <span>显示熟悉度</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={bldCodeHover.showRating}
                  onChange={(event) =>
                    setHoverOption(
                      "showRating",
                      event.currentTarget.checked,
                    )}
                />
                <span>显示评分</span>
              </label>
              <div className="settings-bld-hover-children">
                <label>
                  <input
                    type="checkbox"
                    disabled={!bldCodeHover.formulaEnabled}
                    checked={bldCodeHover.showAlgorithm}
                    onChange={(event) =>
                      setHoverOption(
                        "showAlgorithm",
                        event.currentTarget.checked,
                      )}
                  />
                  <span>显示公式</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    disabled={!bldCodeHover.formulaEnabled}
                    checked={bldCodeHover.showCommutator}
                    onChange={(event) =>
                      setHoverOption(
                        "showCommutator",
                        event.currentTarget.checked,
                      )}
                  />
                  <span>显示交换子</span>
                </label>
              </div>
            </fieldset>
            <fieldset className="settings-bld-hover">
              <legend>算法推荐</legend>
              <label>
                <input
                  type="checkbox"
                  checked={formulaRecommendationEnabled}
                  onChange={(event) =>
                    setFormulaRecommendationEnabled(
                      event.currentTarget.checked,
                    )}
                />
                <span>按照公式记忆水平推荐</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={mnemonicRecommendationEnabled}
                  onChange={(event) =>
                    setMnemonicRecommendationEnabled(
                      event.currentTarget.checked,
                    )}
                />
                <span>按照联想词记忆水平推荐</span>
              </label>
            </fieldset>
            <fieldset className="settings-bld-hover settings-bld-fsrs">
              <legend>FSRS 参数</legend>
              <label>
                <span>目标记忆率</span>
                <input
                  type="number"
                  min="70"
                  max="99"
                  step="1"
                  value={requestRetentionPercent}
                  onChange={(event) =>
                    setRequestRetentionPercent(event.currentTarget.valueAsNumber)
                  }
                />
                <span>%</span>
              </label>
              <label>
                <span>最大间隔</span>
                <input
                  type="number"
                  min="1"
                  max="36500"
                  step="1"
                  value={maximumIntervalDays}
                  onChange={(event) =>
                    setMaximumIntervalDays(event.currentTarget.valueAsNumber)
                  }
                />
                <span>天</span>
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
          <button type="button" disabled={saving} onClick={onCancel}>
            取消
          </button>
          <button
            type="submit"
            className="is-primary"
            disabled={saving || !changed || Boolean(floatingPositionError)}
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
