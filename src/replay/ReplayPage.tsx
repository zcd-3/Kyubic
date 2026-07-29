import { useCallback, useEffect, useRef, useState } from "react";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import type { SolveRecord } from "../types/records";
import {
  createReplayController,
  type ReplayController,
  type ReplayState,
} from "./replayController";
import { ReplayControls } from "./ReplayControls";
import { ReplayCubeViewer } from "./ReplayCubeViewer";
import { ReplayMoveList } from "./ReplayMoveList";
import { ReplayTimeline } from "./ReplayTimeline";
import { ReplayStepList } from "./ReplayStepList";
import { formatTime } from "./replayUtils";

export function ReplayPage({
  record,
  onBack,
}: {
  record: SolveRecord;
  onBack(): void;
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
    [record],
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
    <main className="replay-page">
      <header className="replay-header">
        <button type="button" onClick={onBack}>
          ← 返回实时复原
        </button>
        <div>
          <span>SESSION REPLAY</span>
          <strong>本次复原</strong>
        </div>
        <code>{record.id.slice(0, 8).toUpperCase()}</code>
      </header>

      <section className="replay-workspace">
        <article className="replay-visual">
          <div className="replay-visual-heading">
            <span>PLAYBACK VIEW</span>
            <small>鼠标拖动可改变观察角度</small>
          </div>
          <ReplayCubeViewer onAdapter={handleAdapter} />
        </article>

        <aside className="replay-console">
          <div className="result-block">
            <span>SOLVE TIME · 复原总时长</span>
            <strong>{formatTime(record.durationMs)}</strong>
            <small>SECONDS</small>
          </div>
          <div className="replay-meta">
            <div>
              <span>正式观察</span>
              <strong>{formatTime(record.inspectionMs)}s</strong>
            </div>
            <div>
              <span>阶段内观察</span>
              <strong>{formatTime(record.pauseDurationMs)}s</strong>
            </div>
            <div>
              <span>总 Inspect</span>
              <strong>{formatTime(record.totalInspectMs)}s</strong>
            </div>
            <div>
              <span>总 Execute</span>
              <strong>{formatTime(record.totalExecuteMs)}s</strong>
            </div>
            <div>
              <span>总计</span>
              <strong>{formatTime(record.totalSessionMs)}s</strong>
            </div>
            <div>
              <span>动作</span>
              <strong>{record.moves.length}</strong>
            </div>
            <div>
              <span>方法</span>
              <strong>{record.method.toUpperCase()}</strong>
            </div>
          </div>

          {state && controller ? (
            <>
              <div className="replay-step-line">
                <span>完整复原</span>
                <strong>
                  {Math.max(state.currentMoveIndex + 1, 0)} /{" "}
                  {record.moves.length}
                </strong>
              </div>
              <ReplayMoveList
                record={record}
                currentIndex={state.currentMoveIndex}
                controller={controller}
              />
              <ReplayStepList
                record={record}
                state={state}
                controller={controller}
              />
              <ReplayTimeline
                state={state}
                controller={controller}
                record={record}
              />
              <ReplayControls state={state} controller={controller} />
            </>
          ) : (
            <div className="replay-loading">正在构建真实时间轴…</div>
          )}
        </aside>
      </section>
    </main>
  );
}
