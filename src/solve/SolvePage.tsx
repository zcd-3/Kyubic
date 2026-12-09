import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LiveCubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { KeyboardMoveInput } from "../input/keyboardMoveInput";
import {
  canConfigureSession,
  canReplaceScramble,
} from "../session/SolveSession";
import type { SolveSessionController } from "../session/solveSessionController";
import { formatManualTimerKey, type AppSettingsV8 } from "../settings/appSettings";
import type { InputMode } from "../types/input";
import type { SolveMethod } from "../types/records";
import type {
  FormulaEntryV1,
  MnemonicEntryV2,
} from "../bld/bldLibraryTypes";
import type {
  BldKnowledgeCardV1,
} from "../bld/bldMemory";
import type { FormulaLibraryPrefill } from "./FormulaLibraryDialog";
import {
  BLD_CODE_LENGTH_LABELS,
  BLD_EXACT_CODE_LENGTH_MAXIMUM,
  BLD_FILTER_LABELS,
  type BldCodeLengthLimit,
  type BldMnemonicPracticeFilter,
  type BldRecommendationMode,
  type BldScrambleFilter,
} from "../bld/bldTypes";
import { SettingsDialog } from "../settings/SettingsDialog";
import { BluetoothConnectionPanel } from "./BluetoothConnectionPanel";
import {
  BldRecommendedCode,
  shouldShowBldRecommendedCode,
} from "./BldRecommendedCode";
import { DnfButton } from "./DnfButton";
import { InputModeSelect } from "./InputModeSelect";
import { ManualScrambleDialog } from "./ManualScrambleDialog";
import { BldMnemonicPracticeDialog } from "./BldMnemonicPracticeDialog";
import { BldKnowledgeCardBrowserDialog } from "./BldKnowledgeCardBrowserDialog";
import { MethodSelect } from "./MethodSelect";
import { ResetButton } from "./ResetButton";
import { ScrambleDisplay } from "./ScrambleDisplay";
import { SolveCubeViewer } from "./SolveCubeViewer";
import { StatusMessage } from "./StatusMessage";
import { TimerDisplay } from "./TimerDisplay";
import { useManualTimerKey } from "./useManualTimerKey";

export function SolvePage({
  controller,
  settings,
  onSaveSettings,
  onExportLocalData,
  onImportLocalData,
  onMethodChange,
  onInputModeChange,
  onBldFilterChange,
  onBldCodeLengthLimitChange,
  onBldMnemonicPracticeChange,
  bldAdaptiveFormulaWeight,
  bldRecommendationMode = "random",
  onBldRecommendationModeChange,
  replayOpen = false,
  suppressScramble = false,
  formulas = [],
  mnemonics = [],
  knowledgeCards = [],
  onOpenFormulaLibrary,
  onOpenMnemonicLibrary,
  onBrowseMnemonicLibrary,
}: {
  controller: SolveSessionController;
  settings: AppSettingsV8;
  onSaveSettings(
    settings: AppSettingsV8,
    bldAdaptiveFormulaWeight: number,
  ): Promise<void>;
  onExportLocalData?(): Promise<void>;
  onImportLocalData?(value: unknown): Promise<boolean>;
  onMethodChange?(method: SolveMethod): void;
  onInputModeChange?(mode: InputMode): void;
  onBldFilterChange?(filter: BldScrambleFilter): void;
  onBldCodeLengthLimitChange?(limit: BldCodeLengthLimit): void;
  onBldMnemonicPracticeChange?(filter: BldMnemonicPracticeFilter | undefined): void;
  bldAdaptiveFormulaWeight?: number;
  bldRecommendationMode?: BldRecommendationMode;
  onBldRecommendationModeChange?(mode: BldRecommendationMode): void;
  replayOpen?: boolean;
  suppressScramble?: boolean;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV2[];
  knowledgeCards?: readonly BldKnowledgeCardV1[];
  onOpenFormulaLibrary?(prefill?: FormulaLibraryPrefill): void;
  onOpenMnemonicLibrary?(prefill?: string): void;
  onBrowseMnemonicLibrary?(): void;
}): React.JSX.Element {
  const headerRef = useRef<HTMLElement>(null);
  const scrambleStripRef = useRef<HTMLDivElement>(null);
  const cubeViewerRef = useRef<LiveCubingPlayerAdapter | null>(null);
  const [session, setSession] = useState(controller.getState());
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [mnemonicPracticeOpen, setMnemonicPracticeOpen] = useState(false);
  const [knowledgeCardsOpen, setKnowledgeCardsOpen] = useState(false);
  const manualTimerKey = settings.manualTimer.enabled ? settings.manualTimer.key : null;
  const timerKeyState = useManualTimerKey(controller, manualTimerKey, session);

  useLayoutEffect(() => {
    const header = headerRef.current;
    const strip = replayOpen ? scrambleStripRef.current : null;
    const shell = header?.closest<HTMLElement>(".main-shell");
    if (!header || !shell) return;

    const updateHeight = () => {
      shell.style.setProperty("--header-height", `${header.offsetHeight}px`);
      if (strip) {
        shell.style.setProperty("--scramble-strip-height", `${strip.offsetHeight}px`);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    if (strip) observer.observe(strip);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--header-height");
      shell.style.removeProperty("--scramble-strip-height");
    };
  }, [replayOpen, suppressScramble]);

  useEffect(() => controller.subscribe(setSession), [controller]);

  useEffect(
    () => () => controller.setInputSuspended(false),
    [controller],
  );

  useEffect(() => {
    if (session.inputMode !== "keyboard") {
      return;
    }
    const input = new KeyboardMoveInput();
    const unsubscribe = input.subscribe((event) =>
      controller.handleInput(event),
    );
    input.start();
    return () => {
      unsubscribe();
      input.stop();
    };
  }, [controller, session.inputMode]);

  const handleAdapter = useCallback(
    (adapter: LiveCubingPlayerAdapter | null) => {
      cubeViewerRef.current = adapter;
      controller.setPlayerAdapter(adapter);
    },
    [controller],
  );

  const canConfigure = canConfigureSession(session);
  const canReplace = canReplaceScramble(session);
  const showBldRecommendedCode =
    shouldShowBldRecommendedCode(
      session,
      settings.display.bldRecommendedCodeCloseTime,
    ) && session.bld?.solveCode;

  return (
    <main className="solve-page">
      <header ref={headerRef} className="app-header">
        <MethodSelect
          method={session.method}
          onChange={(method) => {
            controller.setMethod(method);
            onMethodChange?.(method);
          }}
        />
        <InputModeSelect
          mode={session.inputMode}
          disabled={!canConfigure}
          onChange={(mode) => {
            controller.setInputMode(mode);
            onInputModeChange?.(mode);
          }}
        />
        {session.inputMode === "bluetooth" ? (
          <BluetoothConnectionPanel
            controller={controller}
            cubeViewerRef={cubeViewerRef}
            gyroFollowEnabled={settings.display.gyroFollowEnabled}
          />
        ) : null}
        <div className="app-header-actions">
          {settings.display.manualScrambleButton ? (
            <button
              className="toolbar-button"
              type="button"
              disabled={!canReplace}
              onClick={() => setManualDialogOpen(true)}
            >
              Manual 打乱
            </button>
          ) : null}
          <ResetButton onReset={() => controller.reset()} />
          <button
            className="toolbar-button"
            type="button"
            onClick={() => onOpenFormulaLibrary?.()}
            disabled={!canConfigure}
          >
            公式库
          </button>
          <button
            className="toolbar-button"
            type="button"
            onClick={() => onOpenMnemonicLibrary?.()}
            disabled={!canConfigure}
          >
            联想词库
          </button>
          <button
            className="toolbar-button mnemonic-browse-button"
            type="button"
            aria-label="浏览联想词库"
            title="浏览联想词库"
            onClick={() => onBrowseMnemonicLibrary?.()}
            disabled={!canConfigure}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            className="toolbar-button"
            type="button"
            disabled={!canConfigure}
            onClick={() => {
              if (!canConfigureSession(controller.getState())) return;
              controller.setInputSuspended(true);
              setKnowledgeCardsOpen(true);
            }}
          >
            记忆状态
          </button>
          <button
            className="toolbar-button settings-button"
            type="button"
            aria-label="打开设置"
            title="设置"
            disabled={!canConfigure}
            onClick={() => {
              if (!canConfigureSession(controller.getState())) return;
              controller.setInputSuspended(true);
              setManualDialogOpen(false);
              setSettingsDialogOpen(true);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M9.6 2.5h4.8l.6 2.3c.5.2 1 .5 1.5.9l2.3-.7 2.4 4.1-1.7 1.7v1.8l1.7 1.7-2.4 4.1-2.3-.7c-.5.4-1 .7-1.5.9l-.6 2.3H9.6L9 18.6c-.5-.2-1-.5-1.5-.9l-2.3.7-2.4-4.1 1.7-1.7v-1.8L2.8 9.1 5.2 5l2.3.7c.5-.4 1-.7 1.5-.9l.6-2.3Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <circle
                cx="12"
                cy="11.7"
                r="3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            </svg>
            <span>设置</span>
          </button>
        </div>
      </header>

      <section className="solve-workspace">
        {suppressScramble ? null : (
          <div
            ref={scrambleStripRef}
            className={[
              replayOpen ? "next-scramble-strip" : "scramble-slot",
              session.method === "bld" ? "is-bld-generator" : "",
            ].filter(Boolean).join(" ")}
          >
            <ScrambleDisplay session={session} />
            {session.method === "bld" &&
            session.status === "ready" &&
            session.scrambleLoadState !== "generating" ? (
              <div className="bld-generator-panel">
                <label>
                  <span>筛选</span>
                  <select
                    value={session.bldFilter}
                    disabled={!canReplace}
                    onChange={(event) => {
                      const filter = event.currentTarget
                        .value as BldScrambleFilter;
                      controller.setBldFilter(filter);
                      onBldFilterChange?.(filter);
                      const maximum = BLD_EXACT_CODE_LENGTH_MAXIMUM[filter];
                      if (
                        session.bldMnemonicPractice &&
                        session.bldCodeLengthLimit > maximum
                      ) {
                        controller.setBldCodeLengthLimit(maximum);
                        onBldCodeLengthLimitChange?.(maximum);
                      }
                    }}
                  >
                    {Object.entries(BLD_FILTER_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  <span>code 长度 {session.bldMnemonicPractice ? "=" : "≤"}</span>
                  <select
                    value={session.bldCodeLengthLimit}
                    disabled={!canReplace}
                    onChange={(event) => {
                      const limit = Number(
                        event.currentTarget.value,
                      ) as BldCodeLengthLimit;
                      controller.setBldCodeLengthLimit(limit);
                      onBldCodeLengthLimitChange?.(limit);
                    }}
                  >
                    {Object.entries(BLD_CODE_LENGTH_LABELS)
                      .filter(([value]) =>
                        !session.bldMnemonicPractice ||
                        Number(value) <= BLD_EXACT_CODE_LENGTH_MAXIMUM[session.bldFilter]
                      ).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {session.bldMnemonicPractice ? value : label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  <span>推荐</span>
                  <select
                    aria-label="BLD 推荐模式"
                    value={bldRecommendationMode}
                    disabled={!canReplace}
                    onChange={(event) => onBldRecommendationModeChange?.(
                      event.currentTarget.value as BldRecommendationMode,
                    )}
                  >
                    <option value="random">Random</option>
                    <option value="adaptive">Adaptive</option>
                  </select>
                </label>
                <div className="bld-generator-actions">
                  <button
                    type="button"
                    className={session.bldMnemonicPractice ? "is-active" : undefined}
                    aria-haspopup="dialog"
                    disabled={!canReplace}
                    onClick={() => {
                      controller.setInputSuspended(true);
                      setMnemonicPracticeOpen(true);
                    }}
                  >联想词专项练习</button>
                  <button
                    type="button"
                    disabled={!canReplace}
                    onClick={() => controller.reset()}
                  >
                    Next
                  </button>
                </div>
                {replayOpen && showBldRecommendedCode ? (
                  <BldRecommendedCode
                    code={showBldRecommendedCode}
                    bldSettings={settings.methods.bld}
                    hoverSettings={settings.display.bldCodeHover}
                    formulas={formulas}
                    mnemonics={mnemonics}
                    knowledgeCards={knowledgeCards}
                    onAddFormula={onOpenFormulaLibrary}
                    onAddMnemonic={onOpenMnemonicLibrary}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        )}
        <div className="cube-stage">
          <SolveCubeViewer onAdapter={handleAdapter} />
        </div>
        {!replayOpen && showBldRecommendedCode ? (
          <BldRecommendedCode
            code={showBldRecommendedCode}
            bldSettings={settings.methods.bld}
            hoverSettings={settings.display.bldCodeHover}
            formulas={formulas}
            mnemonics={mnemonics}
            knowledgeCards={knowledgeCards}
            onAddFormula={onOpenFormulaLibrary}
            onAddMnemonic={onOpenMnemonicLibrary}
          />
        ) : null}
        <TimerDisplay session={session} keyState={timerKeyState} />
        {session.status === "inspection" ||
        session.status === "solving" ? (
          <DnfButton onDnf={() => controller.markDnf()} />
        ) : null}
        <StatusMessage
          status={session.status}
          manualKeyLabel={manualTimerKey && formatManualTimerKey(manualTimerKey)}
          timerArmed={timerKeyState === "armed"}
        />
        {session.errorMessage && session.status !== "correcting" ? (
          <div className="session-error" role="alert">
            <span>{session.errorMessage}</span>
            {session.scrambleLoadState === "error" ? (
              <button
                type="button"
                onClick={() => controller.generateRandomScramble()}
              >
                重试
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {manualDialogOpen ? (
        <ManualScrambleDialog
          onCancel={() => setManualDialogOpen(false)}
          onConfirm={(scramble) => {
            controller.beginScramble(scramble, "manual");
            setManualDialogOpen(false);
          }}
        />
      ) : null}
      {mnemonicPracticeOpen ? (
        <BldMnemonicPracticeDialog
          settings={settings.methods.bld}
          selection={session.bldMnemonicPractice}
          onCancel={() => {
            setMnemonicPracticeOpen(false);
            controller.setInputSuspended(false);
          }}
          onSave={(selection) => {
            const changed = JSON.stringify(selection) !== JSON.stringify(session.bldMnemonicPractice);
            controller.setBldMnemonicPractice(selection);
            onBldMnemonicPracticeChange?.(selection);
            const maximum = BLD_EXACT_CODE_LENGTH_MAXIMUM[session.bldFilter];
            if (selection && session.bldCodeLengthLimit > maximum) {
              controller.setBldCodeLengthLimit(maximum);
              onBldCodeLengthLimitChange?.(maximum);
            }
            setMnemonicPracticeOpen(false);
            controller.setInputSuspended(false);
            if (changed) controller.reset();
          }}
        />
      ) : null}
      {knowledgeCardsOpen ? (
        <BldKnowledgeCardBrowserDialog
          cards={knowledgeCards}
          settings={settings.methods.bld}
          onCancel={() => {
            setKnowledgeCardsOpen(false);
            controller.setInputSuspended(false);
          }}
        />
      ) : null}
      {settingsDialogOpen ? (
        <SettingsDialog
          settings={settings}
          bldAdaptiveFormulaWeight={bldAdaptiveFormulaWeight}
          onExportLocalData={onExportLocalData}
          onImportLocalData={onImportLocalData}
          onCancel={() => {
            setSettingsDialogOpen(false);
            controller.setInputSuspended(false);
          }}
          onSave={async (nextSettings, adaptiveFormulaWeight) => {
            await onSaveSettings(nextSettings, adaptiveFormulaWeight);
            setSettingsDialogOpen(false);
            controller.setInputSuspended(false);
          }}
          onImported={() => {
            setSettingsDialogOpen(false);
            controller.setInputSuspended(false);
          }}
        />
      ) : null}
    </main>
  );
}
