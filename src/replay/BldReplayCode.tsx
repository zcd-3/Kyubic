import { formatBldCodeUnitLabel } from "../bld/bldCodeUnits";
import type { BldLetterScheme } from "../bld/bldTypes";
import type { BldSolveRecord } from "../types/records";
import type { BldSettingsV2 } from "../bld/bldTypes";
import type { BldCodeHoverSettings } from "../settings/appSettings";
import type {
  FormulaEntryV1,
  MnemonicEntryV1,
} from "../bld/bldLibraryTypes";
import type {
  BldReviewCardV1,
  BldReviewHandler,
} from "../bld/bldMemory";
import type { FormulaLibraryPrefill } from "../solve/FormulaLibraryDialog";
import { BldCodeText } from "../solve/BldCodeText";

export function BldReplayCode({
  record,
  settings,
  hoverSettings,
  formulas = [],
  mnemonics = [],
  reviewCards = [],
  onAddFormula,
  onAddMnemonic,
  onReview,
}: {
  record: BldSolveRecord;
  settings: BldSettingsV2;
  hoverSettings: BldCodeHoverSettings;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV1[];
  reviewCards?: readonly BldReviewCardV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
  onReview?: BldReviewHandler;
}): React.JSX.Element {
  const letters: BldLetterScheme = settings.letters;
  const units = record.bld.progress.units;
  return (
    <section className="replay-bld-codes" aria-label="盲拧复原编码">
      <div className="replay-bld-code-group">
        <h3>玩家复原 code</h3>
        {units.length > 0 ? (
          <div className="bld-code-units">
            {units.map((unit) => {
              const status =
                unit.source === "player" ? "已完成" : "推导补全";
              const label = formatBldCodeUnitLabel(unit, letters);
              return (
                <span
                  key={unit.id}
                  className={`bld-code-unit is-${unit.source}`}
                  aria-label={`${label}，${status}`}
                >
                  <strong>
                    {unit.kind === "edge-cycle" ? (
                      <>
                        棱<BldCodeText
                          type="edge"
                          letters={unit.edgeTargets.map(
                            (target) => letters.edges[target as keyof typeof letters.edges],
                          )}
                          targets={unit.edgeTargets}
                          buffer={settings.edgeBuffer}
                          hoverSettings={hoverSettings}
                          formulas={formulas}
                          mnemonics={mnemonics}
                          reviewCards={reviewCards}
                          onAddFormula={onAddFormula}
                          onAddMnemonic={onAddMnemonic}
                          onReview={onReview}
                        />
                      </>
                    ) : unit.kind === "corner-cycle" ? (
                      <>
                        角<BldCodeText
                          type="corner"
                          letters={unit.cornerTargets.map(
                            (target) => letters.corners[target as keyof typeof letters.corners],
                          )}
                          targets={unit.cornerTargets}
                          buffer={settings.cornerBuffer}
                          hoverSettings={hoverSettings}
                          formulas={formulas}
                          mnemonics={mnemonics}
                          reviewCards={reviewCards}
                          onAddFormula={onAddFormula}
                          onAddMnemonic={onAddMnemonic}
                          onReview={onReview}
                        />
                      </>
                    ) : label}
                  </strong>
                  <small>{status}</small>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="bld-code-empty">没有可显示的复原 code</p>
        )}
        <label className="bld-player-sequence">
          <span>玩家复原序列</span>
          <textarea
            className="bld-player-sequence-text"
            readOnly
            spellCheck={false}
            aria-label="玩家复原序列"
            value={record.solutionAlg}
            placeholder="没有记录到复原动作"
          />
        </label>
        <div className="bld-code-legend" aria-label="复原 code 图例">
          <span className="is-player">绿色：玩家已完成</span>
          <span className="is-inferred">黄色：DNF 后推导补全</span>
        </div>
      </div>
    </section>
  );
}
