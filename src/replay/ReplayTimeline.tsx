import type {
  ReplayController,
  ReplayState,
} from "./replayController";
import { formatTime } from "./replayUtils";
import type { SolveRecord } from "../types/records";
import { isDnf } from "../records/solveResult";

export function ReplayTimeline({
  state,
  controller,
  record,
}: {
  state: ReplayState;
  controller: ReplayController;
  record: SolveRecord;
}): React.JSX.Element {
  const progress =
    state.durationMs > 0
      ? (state.currentTimeMs / state.durationMs) * 100
      : 0;

  const seekFromPointer = (
    event: React.PointerEvent<HTMLInputElement>,
  ): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(
      Math.max((event.clientX - rect.left) / rect.width, 0),
      1,
    );
    controller.seekToTime(ratio * state.durationMs);
  };

  return (
    <div className="replay-timeline">
      <div>
        <span>REAL TIMELINE</span>
        <output>
          {formatTime(
            Math.min(state.currentTimeMs, state.recordedDurationMs),
          )}{" "}
          / {formatTime(state.recordedDurationMs)}
        </output>
      </div>
      <div className="replay-range-wrap">
        <div className="replay-step-markers" aria-hidden="true">
          {record.steps
            .filter(
              (step) =>
                !step.skipped &&
                (isDnf(record) || step.kind !== "bld-error"),
            )
            .map((step) => (
              <span
                key={step.id}
                style={{
                  left: `${
                    (step.startMs /
                      Math.max(state.recordedDurationMs, 1)) *
                    100
                  }%`,
                }}
              />
            ))}
        </div>
        <div className="replay-pause-markers" aria-hidden="true">
          {record.pauses.map((pause) => {
            const duration = Math.max(state.recordedDurationMs, 1);
            return (
              <span
                key={`${pause.afterMoveIndex}-${pause.beforeMoveIndex}`}
                title={`估算停顿 ${formatTime(pause.durationMs)}s`}
                style={{
                  left: `${(pause.startMs / duration) * 100}%`,
                  width: `${(pause.durationMs / duration) * 100}%`,
                }}
              />
            );
          })}
        </div>
        <input
          type="range"
          min="0"
          max={state.durationMs}
          step="1"
          value={Math.round(state.currentTimeMs)}
          aria-label="回放时间轴"
          style={{ "--progress": `${progress}%` } as React.CSSProperties}
          onPointerDown={(event) => {
            event.preventDefault();
            controller.pause();
            event.currentTarget.setPointerCapture(event.pointerId);
            seekFromPointer(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              seekFromPointer(event);
            }
          }}
          onPointerUp={(event) => {
            seekFromPointer(event);
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onPointerCancel={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
          onChange={(event) => {
            const targetTimeMs = Number(event.currentTarget.value);
            controller.pause();
            controller.seekToTime(targetTimeMs);
          }}
        />
      </div>
      {record.pauses.length > 0 && (
        <small className="replay-pause-note">
          黄色区段为无转动事件的估算停顿
        </small>
      )}
    </div>
  );
}
