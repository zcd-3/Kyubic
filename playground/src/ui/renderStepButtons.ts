import type { ReplayData } from "../domain/replayTypes";
import type {
  ReplayController,
  ReplayControllerState,
} from "../player/replayController";

export interface StepButtonsView {
  element: HTMLElement;
  update(state: ReplayControllerState): void;
}

export function renderStepButtons(
  replay: ReplayData,
  controller: ReplayController,
): StepButtonsView {
  const element = document.createElement("div");
  element.className = "step-buttons";
  element.setAttribute("aria-label", "复原阶段");
  const buttons = replay.steps.map((step) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "step-button";
    button.textContent = step.skipped
      ? `${step.label}（跳过）`
      : step.label;
    button.disabled = step.skipped;
    button.classList.toggle("is-skipped", step.skipped);
    button.addEventListener("click", () => {
      controller.pause();
      controller.seekToRealTime(step.startTimeMs);
    });
    element.append(button);
    return button;
  });

  return {
    element,
    update(state) {
      replay.steps.forEach((step, index) => {
        const isActive =
          !step.skipped &&
          state.realTimeMs >= step.startTimeMs &&
          state.realTimeMs < step.endTimeMs &&
          state.status !== "finished";
        const isCompleted =
          !step.skipped && state.realTimeMs >= step.endTimeMs;
        buttons[index].classList.toggle("is-active", isActive);
        buttons[index].classList.toggle("is-completed", isCompleted);
        buttons[index].setAttribute(
          "aria-current",
          isActive ? "step" : "false",
        );
      });
    },
  };
}
