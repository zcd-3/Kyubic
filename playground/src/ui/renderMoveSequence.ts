import type { ReplayData } from "../domain/replayTypes";
import type {
  ReplayController,
  ReplayControllerState,
} from "../player/replayController";

export interface MoveSequenceView {
  element: HTMLElement;
  update(state: ReplayControllerState): void;
}

export function renderMoveSequence(
  replay: ReplayData,
  controller: ReplayController,
): MoveSequenceView {
  const element = document.createElement("div");
  element.className = "move-sequence";
  element.setAttribute("aria-label", "完整转动序列");
  const buttons = replay.moves.map((move) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "move-token is-pending";
    button.dataset.moveIndex = String(move.index);
    button.textContent = move.notation;
    button.title = `${move.notation} · ${(move.timestampMs / 1000).toFixed(3)} s`;
    button.addEventListener("click", () => {
      controller.pause();
      controller.seekToRealTime(move.timestampMs);
    });
    element.append(button);
    return button;
  });
  let lastActiveIndex = -1;

  return {
    element,
    update(state) {
      let activeIndex = -1;

      replay.moves.forEach((move, index) => {
        const segment = controller.segments[index];
        const isActive =
          segment.realVisualStartMs <= state.realTimeMs &&
          state.realTimeMs < segment.realEndMs;
        const isCompleted = state.realTimeMs >= move.timestampMs;

        if (isActive) {
          activeIndex = index;
        }

        buttons[index].classList.toggle("is-active", isActive);
        buttons[index].classList.toggle(
          "is-completed",
          !isActive && isCompleted,
        );
        buttons[index].classList.toggle(
          "is-pending",
          !isActive && !isCompleted,
        );
      });

      if (activeIndex !== lastActiveIndex && activeIndex >= 0) {
        buttons[activeIndex].scrollIntoView({
          block: "nearest",
          inline: "center",
          behavior: "smooth",
        });
      }

      lastActiveIndex = activeIndex;
    },
  };
}
