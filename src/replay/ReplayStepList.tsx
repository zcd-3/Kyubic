import type { SolveRecord } from "../types/records";
import type {
  ReplayController,
  ReplayState,
} from "./replayController";
import { formatTime } from "./replayUtils";

export function ReplayStepList({
  record,
  state,
  controller,
}: {
  record: SolveRecord;
  state: ReplayState;
  controller: ReplayController;
}): React.JSX.Element {
  return (
    <section className="cfop-step-panel">
      <div className="cfop-step-heading">
        <span>CFOP 阶段</span>
        <small>
          自动判定
          {record.detectedCfopCrossColor === "white" ? "白底" : "黄底"}
        </small>
      </div>
      <div className="cfop-step-list">
        {record.steps.map((step, index) => {
          const active = state.currentStepIndex === index;
          const completed =
            !step.skipped && !active && state.currentTimeMs >= step.endMs;
          const statusLabel = step.skipped
            ? "跳过"
            : active
              ? "当前"
              : completed
                ? "完成"
                : "等待";
          return (
            <button
              type="button"
              key={step.id}
              className={[
                active ? "is-current" : "",
                completed ? "is-completed" : "",
                step.skipped ? "is-skipped" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              disabled={step.skipped}
              aria-label={`${step.label}，${statusLabel}`}
              onClick={() => {
                if (step.id === "full-solve") {
                  controller.pause();
                  controller.seekToTime(step.startMs);
                } else {
                  controller.seekToStep(step.id);
                }
              }}
            >
              <span className="step-name">{step.label}</span>
              <span className="step-time">
                {step.skipped ? "跳过" : `${formatTime(step.durationMs)}s`}
              </span>
              <span className="step-split">
                I {formatTime(step.inspectMs)} · E{" "}
                {formatTime(step.executeMs)}
              </span>
              <span className="step-moves">{step.moveCount} moves</span>
              <span className="step-state">{statusLabel}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
