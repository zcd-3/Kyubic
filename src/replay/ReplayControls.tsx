import type {
  PlaybackSpeed,
  ReplayController,
  ReplayState,
} from "./replayController";

const SPEEDS: PlaybackSpeed[] = [0.25, 0.5, 1, 1.5, 2];

export function ReplayControls({
  state,
  controller,
}: {
  state: ReplayState;
  controller: ReplayController;
}): React.JSX.Element {
  return (
    <div className="replay-controls">
      <div className="transport">
        <button
          type="button"
          onClick={() => controller.previousMove()}
          aria-label="上一步"
          title="上一步"
        >
          |◀
        </button>
        <button
          type="button"
          className="play-toggle"
          onClick={() => controller.togglePlay()}
          aria-label={state.playing ? "暂停" : "播放"}
          title={state.playing ? "暂停" : "播放"}
        >
          {state.playing ? "Ⅱ" : "▶"}
        </button>
        <button
          type="button"
          onClick={() => controller.nextMove()}
          aria-label="下一步"
          title="下一步"
        >
          ▶|
        </button>
      </div>
      <div className="replay-speeds" aria-label="播放速度">
        {SPEEDS.map((speed) => (
          <button
            type="button"
            key={speed}
            className={state.speed === speed ? "is-active" : ""}
            aria-pressed={state.speed === speed}
            onClick={() => controller.setSpeed(speed)}
          >
            {speed}×
          </button>
        ))}
      </div>
    </div>
  );
}
