import type { BldSolveCode } from "../bld/bldTypes";
import type {
  BldCodeHoverSettings,
  BldRecommendedCodeCloseTime,
} from "../settings/appSettings";
import type { SolveSession } from "../types/session";
import type { BldSettingsV2 } from "../bld/bldTypes";
import type {
  FormulaEntryV1,
  MnemonicEntryV1,
} from "../bld/bldLibraryTypes";
import type {
  BldReviewCardV1,
  BldReviewHandler,
} from "../bld/bldMemory";
import type { FormulaLibraryPrefill } from "./FormulaLibraryDialog";
import { BldCodeText } from "./BldCodeText";

const NO_HOVER: BldCodeHoverSettings = {
  mnemonicEnabled: false,
  formulaEnabled: false,
  showFamiliarity: true,
  showRating: true,
  showAlgorithm: true,
  showCommutator: true,
};

function currentTargets(
  targets: readonly string[] | undefined,
  letters: readonly string[],
  scheme: Readonly<Record<string, string>>,
): string[] {
  if (targets?.length === letters.length) {
    return [...targets];
  }
  const byLetter = new Map(
    Object.entries(scheme).map(([target, letter]) => [letter, target]),
  );
  return letters.flatMap((letter) => {
    const target = byLetter.get(letter);
    return target ? [target] : [];
  });
}

export function shouldShowBldRecommendedCode(
  session: SolveSession,
  closeTime: BldRecommendedCodeCloseTime,
): boolean {
  if (session.method !== "bld" || !session.bld?.solveCode) {
    return false;
  }
  switch (closeTime) {
    case "scramble-complete":
      return session.scrambleIndex < session.scrambleTokens.length;
    case "inspection-complete":
      return session.status !== "solving";
    case "never":
      return true;
  }
}

export function BldRecommendedCode({
  code,
  bldSettings,
  hoverSettings = NO_HOVER,
  formulas = [],
  mnemonics = [],
  reviewCards = [],
  onAddFormula,
  onAddMnemonic,
  onReview,
}: {
  code: BldSolveCode;
  bldSettings?: BldSettingsV2;
  hoverSettings?: BldCodeHoverSettings;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV1[];
  reviewCards?: readonly BldReviewCardV1[];
  onAddFormula?(prefill: FormulaLibraryPrefill): void;
  onAddMnemonic?(prefill: string): void;
  onReview?: BldReviewHandler;
}): React.JSX.Element {
  const hoverEnabled = hoverSettings.mnemonicEnabled ||
    hoverSettings.formulaEnabled;
  const edgeTargets = bldSettings
    ? currentTargets(code.edgeTargets, code.edges, bldSettings.letters.edges)
    : [];
  const cornerTargets = bldSettings
    ? currentTargets(
        code.cornerTargets,
        code.corners,
        bldSettings.letters.corners,
      )
    : [];
  return (
    <section className="bld-recommended-code" aria-label="推荐 code">
      <strong>推荐 code</strong>
      <dl className="bld-solving-code">
        <div>
          <dt>棱编码</dt>
          <dd className={hoverEnabled ? "allows-code-tooltip" : undefined}>{bldSettings ? (
            <BldCodeText
              type="edge"
              letters={code.edges}
              targets={edgeTargets}
              buffer={bldSettings.edgeBuffer}
              hoverSettings={hoverSettings}
              formulas={formulas}
              mnemonics={mnemonics}
              reviewCards={reviewCards}
              onAddFormula={onAddFormula}
              onAddMnemonic={onAddMnemonic}
              onReview={onReview}
            />
          ) : code.display.edges}</dd>
        </div>
        <div>
          <dt>角编码</dt>
          <dd className={hoverEnabled ? "allows-code-tooltip" : undefined}>{bldSettings ? (
            <BldCodeText
              type="corner"
              letters={code.corners}
              targets={cornerTargets}
              buffer={bldSettings.cornerBuffer}
              hoverSettings={hoverSettings}
              formulas={formulas}
              mnemonics={mnemonics}
              reviewCards={reviewCards}
              onAddFormula={onAddFormula}
              onAddMnemonic={onAddMnemonic}
              onReview={onReview}
            />
          ) : code.display.corners}</dd>
        </div>
      </dl>
    </section>
  );
}
