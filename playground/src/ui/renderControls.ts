import type { PlaybackSpeed, ReplayData } from "../domain/replayTypes";
import type {
  ReplayController,
  ReplayControllerState,
} from "../player/replayController";
import { formatMilliseconds } from "./renderMetrics";

const SPEEDS: PlaybackSpeed[] = [0.25, 0.5, 1, 2, 4];

export interface ControlsView {
  element: HTMLElement;
  update(state: ReplayControllerState): void;
}

export function renderControls(
  replay: ReplayData,
  controller: ReplayController,
): ControlsView {
  const element = document.createElement("div");
  element.className = "controls-panel";

  const live = document.createElement("div");
  live.className = "playback-readout";
  live.setAttribute("aria-live", "polite");

  const primaryRow = document.createElement("div");
  primaryRow.className = "control-row";
  const previousButton = makeIconButton("|◀", "上一步", "secondary");
  const playButton = makeIconButton("▶", "播放", "primary");
  const nextButton = makeIconButton("▶|", "下一步", "secondary");
  primaryRow.append(previousButton, playButton, nextButton);

  const speedGroup = document.createElement("div");
  speedGroup.className = "speed-group";
  speedGroup.setAttribute("aria-label", "播放倍速");
  const speedButtons = SPEEDS.map((speed) => {
    const button = makeButton(`${speed}×`, "speed-button");
    button.addEventListener("click", () => controller.setSpeed(speed));
    speedGroup.append(button);
    return button;
  });

  const sliderWrap = document.createElement("div");
  sliderWrap.className = "slider-wrap";
  const moveWindow = document.createElement("div");
  moveWindow.className = "move-window";
  moveWindow.setAttribute("aria-label", "当前位置附近的转动序列");
  const moveTrack = document.createElement("div");
  moveTrack.className = "move-window-track";
  const moveWindowTokens = replay.moves.map((move) => {
    const token = document.createElement("span");
    token.textContent = move.notation;
    moveTrack.append(token);
    return token;
  });
  moveWindow.append(moveTrack);
  const sliderLabels = document.createElement("div");
  sliderLabels.className = "slider-labels";
  sliderLabels.innerHTML =
    '<span>真实时间轴</span><output id="timeline-output"></output>';
  const slider = document.createElement("input");
  slider.id = "timeline-slider";
  slider.type = "range";
  slider.min = "0";
  slider.max = String(controller.totalTimeMs);
  slider.step = "1";
  slider.value = "0";
  slider.setAttribute("aria-label", "复原真实时间进度");
  let isScrubbing = false;

  slider.addEventListener("pointerdown", () => {
    isScrubbing = true;
    slider.classList.add("is-scrubbing");
    moveWindow.classList.add("is-scrubbing");
    controller.pause();
  });
  slider.addEventListener("input", () => {
    const targetTimeMs = Number(slider.value);
    if (!isScrubbing) {
      controller.pause();
    }
    controller.seekToRealTime(targetTimeMs);
  });
  const finishScrubbing = (): void => {
    if (!isScrubbing) {
      return;
    }

    isScrubbing = false;
    slider.classList.remove("is-scrubbing");
    moveWindow.classList.remove("is-scrubbing");
    controller.seekToRealTime(Number(slider.value));
  };
  slider.addEventListener("pointerup", finishScrubbing);
  slider.addEventListener("pointercancel", finishScrubbing);
  slider.addEventListener("change", finishScrubbing);
  sliderWrap.append(sliderLabels, slider);

  previousButton.addEventListener("click", controller.previousMove);
  nextButton.addEventListener("click", controller.nextMove);
  playButton.addEventListener("click", () => {
    if (controller.getState().status === "playing") {
      controller.pause();
    } else {
      controller.play();
    }
  });

  element.append(live, moveWindow, sliderWrap, primaryRow, speedGroup);
  let lastMoveWindowIndex = -2;

  return {
    element,
    update(state) {
      const activeIndex = controller.segments.findIndex(
        (segment) =>
          segment.realVisualStartMs <= state.realTimeMs &&
          state.realTimeMs < segment.realEndMs,
      );
      const completedMoves = replay.moves.filter(
        (move) => move.timestampMs <= state.realTimeMs,
      );
      const stepNumber =
        activeIndex >= 0 ? activeIndex + 1 : completedMoves.length;
      const moveWindowIndex =
        activeIndex >= 0
          ? activeIndex
          : Math.max(completedMoves.length - 1, 0);
      const activeStep =
        replay.steps.find(
          (step) =>
            !step.skipped &&
            step.startTimeMs <= state.realTimeMs &&
            state.realTimeMs < step.endTimeMs,
        ) ??
        replay.steps
          .filter(
            (step) =>
              !step.skipped && step.startTimeMs <= state.realTimeMs,
          )
          .at(-1);

      if (state.status === "finished") {
        live.innerHTML = `
          <strong>播放完成</strong>
          <span>共 ${replay.moves.length} 步 · ${formatMilliseconds(state.realTimeMs)}</span>
        `;
      } else {
        live.innerHTML = `
          <strong>${escapeHtml(activeStep?.label ?? "准备播放")}</strong>
          <span>${formatMilliseconds(state.realTimeMs)} / ${formatMilliseconds(controller.totalTimeMs)}</span>
          <span>${stepNumber} / ${replay.moves.length} 步</span>
        `;
      }

      if (moveWindowIndex !== lastMoveWindowIndex) {
        updateMoveWindow(
          moveWindow,
          moveTrack,
          moveWindowTokens,
          moveWindowIndex,
        );
        lastMoveWindowIndex = moveWindowIndex;
      }

      playButton.textContent = state.status === "playing" ? "Ⅱ" : "▶";
      playButton.setAttribute(
        "aria-label",
        state.status === "playing" ? "暂停播放" : "开始播放",
      );
      if (!isScrubbing) {
        slider.value = String(Math.round(state.realTimeMs));
      }
      const progress =
        controller.totalTimeMs > 0
          ? (state.realTimeMs / controller.totalTimeMs) * 100
          : 0;
      slider.style.setProperty("--timeline-progress", `${progress}%`);
      const output = sliderLabels.querySelector("output");
      if (output) {
        output.textContent = `${formatMilliseconds(state.realTimeMs)} / ${formatMilliseconds(controller.totalTimeMs)}`;
      }
      speedButtons.forEach((button, index) => {
        const isActive = SPEEDS[index] === state.speed;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-pressed", String(isActive));
      });
    },
  };
}

function updateMoveWindow(
  container: HTMLElement,
  track: HTMLElement,
  tokens: HTMLElement[],
  currentIndex: number,
): void {
  tokens.forEach((token, index) => {
    token.classList.toggle("is-current", index === currentIndex);
    token.classList.toggle("is-before", index < currentIndex);
    token.classList.toggle("is-after", index > currentIndex);
  });

  requestAnimationFrame(() => {
    const current = tokens[currentIndex];
    if (!current || !container.isConnected) {
      return;
    }

    const targetOffset =
      container.clientWidth / 2 -
      (current.offsetLeft + current.offsetWidth / 2);
    track.style.transform = `translateX(${targetOffset}px)`;
  });
}

function makeButton(label: string, className: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `control-button ${className}`;
  button.textContent = label;
  return button;
}

function makeIconButton(
  icon: string,
  label: string,
  className: string,
): HTMLButtonElement {
  const button = makeButton(icon, `icon-button ${className}`);
  button.setAttribute("aria-label", label);
  button.title = label;
  return button;
}

function escapeHtml(value: string): string {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}
