import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { CUBE_COLOR_LABELS } from "../orientation/fixedOrientation";
import type { SolveRecord } from "../types/records";
import {
  isBldSolveRecord,
  isCfopSolveRecord,
} from "../types/records";
import type { AppSettingsV8 } from "../settings/appSettings";
import { isDnf } from "../records/solveResult";
import {
  createReplayController,
  type ReplayController,
  type ReplayState,
} from "./replayController";
import { ReplayControls } from "./ReplayControls";
import { ReplayAnalysisPanel } from "./ReplayAnalysisPanel";
import { ReplayCubeViewer } from "./ReplayCubeViewer";
import { ReplayMoveList } from "./ReplayMoveList";
import { ReplayTimeline } from "./ReplayTimeline";
import { ReplayStepList } from "./ReplayStepList";
import { BldReplayCode } from "./BldReplayCode";
import { formatTime } from "./replayUtils";
import type {
  FormulaEntryV1,
  MnemonicEntryV2,
} from "../bld/bldLibraryTypes";
import type {
  BldKnowledgeCardV1,
} from "../bld/bldMemory";
import type { FormulaLibraryPrefill } from "../solve/FormulaLibraryDialog";
import type { BldKnowledgeIssue } from "../bld/bldMemory";
import { BldKnowledgeFeedbackPanel } from "./BldKnowledgeFeedbackPanel";

function formatCompletedAt(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function ReplayPage({
  record,
  settings,
  onClose,
  onReanalyze,
  reanalyzing = false,
  reanalysisMessage = null,
  offsetForBldGenerator = false,
  formulas = [],
  mnemonics = [],
  knowledgeCards = [],
  onOpenFormulaLibrary,
  onOpenMnemonicLibrary,
  showKnowledgeFeedback = false,
  knowledgeIssues = [],
  onKnowledgeIssuesChange,
}: {
  record: SolveRecord;
  settings: AppSettingsV8;
  onClose(): void;
  onReanalyze?(): void;
  reanalyzing?: boolean;
  reanalysisMessage?: string | null;
  offsetForBldGenerator?: boolean;
  formulas?: readonly FormulaEntryV1[];
  mnemonics?: readonly MnemonicEntryV2[];
  knowledgeCards?: readonly BldKnowledgeCardV1[];
  onOpenFormulaLibrary?(prefill?: FormulaLibraryPrefill): void;
  onOpenMnemonicLibrary?(prefill?: string): void;
  showKnowledgeFeedback?: boolean;
  knowledgeIssues?: readonly BldKnowledgeIssue[];
  onKnowledgeIssuesChange?(issues: BldKnowledgeIssue[]): void;
}): React.JSX.Element {
  const [controller, setController] =
    useState<ReplayController | null>(null);
  const [state, setState] = useState<ReplayState | null>(null);
  const [scrambleCopied, setScrambleCopied] = useState(false);
  const controllerRef = useRef<ReplayController | null>(null);
  const buildVersionRef = useRef(0);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  // Feedback writes deserialize arrays; use analysis content to retain playback.
  const replayRevision = useMemo(() => JSON.stringify([
    record.id, record.scramble, record.solutionAlg, record.moves, record.initialRotations,
    record.rotations, record.steps,
    record.durationMs, record.bld?.settings.orientation,
  ]), [record.id, record.scramble, record.solutionAlg, record.moves, record.initialRotations,
    record.rotations, record.steps,
    record.durationMs, record.bld?.settings.orientation]);

  const handleAdapter = useCallback(
    (adapter: CubingPlayerAdapter) => {
      const buildVersion = ++buildVersionRef.current;
      controllerRef.current?.destroy();
      controllerRef.current = null;
      setController(null);
      setState(null);
      void createReplayController(adapter, record).then((nextController) => {
        if (buildVersion !== buildVersionRef.current) {
          nextController.destroy();
          return;
        }
        controllerRef.current = nextController;
        setController(nextController);
        setState(nextController.getState());
      });
    },
    [replayRevision],
  );

  useEffect(() => {
    if (!controller) {
      return;
    }
    return controller.subscribe(setState);
  }, [controller]);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      buildVersionRef.current += 1;
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, []);

  const copyScramble = useCallback(async () => {
    await navigator.clipboard.writeText(record.scramble);
    setScrambleCopied(true);
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = window.setTimeout(() => {
      setScrambleCopied(false);
      copyFeedbackTimerRef.current = null;
    }, 1600);
  }, [record.scramble]);

  return (
    <section
      className={[
        "replay-window",
        offsetForBldGenerator ? "has-bld-generator-offset" : "",
      ].filter(Boolean).join(" ")}
      role="dialog"
      aria-modal="false"
      aria-label="复盘"
    >
      <header className="replay-header">
        {record.method === "bld" ? (
          <dl>
            <div>
              <dt>完成时间</dt>
              <dd>{formatCompletedAt(record.completedAt)}</dd>
            </div>
            <div>
              <dt>总时间</dt>
              <dd>
                {isDnf(record)
                  ? "DNF"
                  : formatTime(
                      record.resultTimeMs ??
                        record.inspectionMs + record.durationMs,
                    )}
              </dd>
            </div>
          </dl>
        ) : (
          <dl>
          <div>
            <dt>完成时间</dt>
            <dd>{formatCompletedAt(record.completedAt)}</dd>
          </div>
          <div>
            <dt>观察时间</dt>
            <dd>{formatTime(record.inspectionMs)}</dd>
          </div>
          <div>
            <dt>复原时间</dt>
            <dd>
              {isDnf(record)
                ? "DNF"
                : formatTime(record.durationMs)}
            </dd>
          </div>
          <div>
            <dt>模式</dt>
            <dd>{record.method.toUpperCase()}</dd>
          </div>
          {record.rouxColors ? (
            <div>
              <dt>{record.rouxColors.firstBlockSide ? "桥底 / 首桥侧色" : "桥底色"}</dt>
              <dd>
                {CUBE_COLOR_LABELS[record.rouxColors.bottom]}
                {record.rouxColors.firstBlockSide
                  ? ` / ${CUBE_COLOR_LABELS[record.rouxColors.firstBlockSide]}`
                  : ""}
              </dd>
            </div>
          ) : null}
          <div>
            <dt>输入</dt>
            <dd>
              {record.input.mode === "bluetooth" ? "蓝牙" : "键盘"}
            </dd>
          </div>
          </dl>
        )}
        <button
          type="button"
          className="replay-close"
          aria-label="关闭复盘"
          title="关闭复盘"
          onClick={onClose}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div className="replay-content">
        <section
          className="replay-scramble-block"
          aria-labelledby="replay-scramble-label"
        >
          <div className="replay-scramble-heading">
            <span id="replay-scramble-label">打乱</span>
            <div className="replay-scramble">{record.scramble}</div>
            <button
              type="button"
              className="replay-scramble-copy"
              aria-label={scrambleCopied ? "已复制打乱序列" : "复制打乱序列"}
              title={scrambleCopied ? "已复制" : "复制打乱序列"}
              onClick={() => void copyScramble()}
            >
              {scrambleCopied ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m5 12.5 4 4L19 6.5" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="8" y="8" width="11" height="11" rx="2" />
                  <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                </svg>
              )}
            </button>
          </div>
          <span className="sr-only" aria-live="polite">
            {scrambleCopied ? "打乱序列已复制" : ""}
          </span>
        </section>
        {isBldSolveRecord(record) && onReanalyze ? (
          <div className="replay-bld-analysis-actions">
            <button
              type="button"
              disabled={reanalyzing}
              onClick={onReanalyze}
            >
              {reanalyzing ? "正在重新分析…" : "重新分析"}
            </button>
            <span aria-live="polite">{reanalysisMessage ?? ""}</span>
          </div>
        ) : null}
        {isBldSolveRecord(record) ? (
          <BldReplayCode
            record={record}
            settings={settings.methods.bld}
            hoverSettings={settings.display.bldCodeHover}
            formulas={formulas}
            mnemonics={mnemonics}
            knowledgeCards={knowledgeCards}
            onAddFormula={onOpenFormulaLibrary}
            onAddMnemonic={onOpenMnemonicLibrary}
            feedbackPanel={
              showKnowledgeFeedback && onKnowledgeIssuesChange
                ? (
                    <BldKnowledgeFeedbackPanel
                      record={record}
                      formulas={formulas}
                      mnemonics={mnemonics}
                      issues={knowledgeIssues}
                      onAddFormula={onOpenFormulaLibrary}
                      onAddMnemonic={onOpenMnemonicLibrary}
                      onIssuesChange={onKnowledgeIssuesChange}
                    />
                  )
                : undefined
            }
          />
        ) : null}
        <ReplayCubeViewer onAdapter={handleAdapter} />
        {state && controller ? (
          <>
            <div className="replay-transport">
              <ReplayMoveList
                currentIndex={state.currentMoveIndex}
                atStart={state.currentTimeMs === 0}
                controller={controller}
              />
              <ReplayTimeline
                state={state}
                controller={controller}
                record={record}
              />
              <ReplayControls state={state} controller={controller} />
            </div>
            {isCfopSolveRecord(record) || isBldSolveRecord(record) ||
            record.method === "roux" ? (
              <ReplayStepList
                record={record}
                state={state}
                controller={controller}
                bldLetters={settings.methods.bld.letters}
              />
            ) : null}
            {isCfopSolveRecord(record) ? (
              <ReplayAnalysisPanel
                record={record}
                crossColors={Array.from(
                  new Set([
                    record.detectedCfopCrossColor,
                    ...(
                      record.cfopCandidateCrossColors ??
                      settings.methods.cfop.crossColors
                    ),
                  ]),
                )}
              />
            ) : null}
          </>
        ) : (
          <div className="replay-loading">正在构建回放</div>
        )}
      </div>
    </section>
  );
}
