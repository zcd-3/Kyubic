import { useCallback, useEffect, useRef, useState } from "react";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import type {
  AiReplayAnalysis,
  SolveRecord,
} from "../types/records";
import {
  isBldSolveRecord,
  isCfopSolveRecord,
} from "../types/records";
import type { AppSettingsV2 } from "../settings/appSettings";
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
import { BldReplayAiPlaceholder } from "./BldReplayAiPlaceholder";
import { BldReplayCode } from "./BldReplayCode";
import { formatTime } from "./replayUtils";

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
  onSaveAiAnalysis,
  offsetForBldGenerator = false,
}: {
  record: SolveRecord;
  settings: AppSettingsV2;
  onSaveAiAnalysis(
    recordId: string,
    analysis: AiReplayAnalysis,
  ): Promise<void>;
  offsetForBldGenerator?: boolean;
}): React.JSX.Element {
  const [controller, setController] =
    useState<ReplayController | null>(null);
  const [state, setState] = useState<ReplayState | null>(null);
  const controllerRef = useRef<ReplayController | null>(null);
  const buildVersionRef = useRef(0);

  const handleAdapter = useCallback(
    (adapter: CubingPlayerAdapter) => {
      const buildVersion = ++buildVersionRef.current;
      controllerRef.current?.destroy();
      controllerRef.current = null;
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
    [record.id],
  );

  useEffect(() => {
    if (!controller) {
      return;
    }
    return controller.subscribe(setState);
  }, [controller]);

  useEffect(() => {
    return () => {
      buildVersionRef.current += 1;
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, []);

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
                  : `${formatTime(
                      record.resultTimeMs ??
                        record.inspectionMs + record.durationMs,
                    )}s`}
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
            <dd>{formatTime(record.inspectionMs)}s</dd>
          </div>
          <div>
            <dt>复原时间</dt>
            <dd>
              {isDnf(record)
                ? "DNF"
                : `${formatTime(record.durationMs)}s`}
            </dd>
          </div>
          <div>
            <dt>模式</dt>
            <dd>{record.method.toUpperCase()}</dd>
          </div>
          <div>
            <dt>输入</dt>
            <dd>
              {record.input.mode === "bluetooth" ? "蓝牙" : "键盘"}
            </dd>
          </div>
          </dl>
        )}
      </header>

      <div className="replay-content">
        <div className="replay-scramble">{record.scramble}</div>
        {isBldSolveRecord(record) ? (
          <BldReplayCode record={record} />
        ) : null}
        <ReplayCubeViewer onAdapter={handleAdapter} />
        {state && controller ? (
          <>
            <div className="replay-transport">
              <ReplayMoveList
                record={record}
                currentIndex={state.currentMoveIndex}
                controller={controller}
              />
              <ReplayTimeline
                state={state}
                controller={controller}
                record={record}
              />
              <ReplayControls state={state} controller={controller} />
            </div>
            {isCfopSolveRecord(record) || isBldSolveRecord(record) ? (
              <ReplayStepList
                record={record}
                state={state}
                controller={controller}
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
                aiEnabled={settings.ai.enabled}
                onSaveAiAnalysis={(analysis) =>
                  onSaveAiAnalysis(record.id, analysis)
                }
              />
            ) : null}
            {isBldSolveRecord(record) ? (
              <BldReplayAiPlaceholder record={record} />
            ) : null}
          </>
        ) : (
          <div className="replay-loading">正在构建回放</div>
        )}
      </div>
    </section>
  );
}
