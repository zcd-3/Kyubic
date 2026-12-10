import { useEffect, useRef } from "react";
import type { ReplayController } from "./replayController";
import { isCubeRotation } from "../cube/cubeRotation";
import { isWideTurn } from "../cube/wideTurn";
import { formatTime } from "./replayUtils";

export function ReplayMoveList({
  currentIndex,
  atStart,
  controller,
}: {
  currentIndex: number;
  atStart: boolean;
  controller: ReplayController;
}): React.JSX.Element {
  const currentRef = useRef<HTMLButtonElement>(null);
  const startingRotation = controller.initialRotations.join(" ");
  const showingStart = atStart && Boolean(startingRotation);

  useEffect(() => {
    const current = currentRef.current;
    const scroller = current?.parentElement;
    if (!current || !scroller) {
      return;
    }
    scroller.scrollTo({
      left:
        current.offsetLeft -
        (scroller.clientWidth - current.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [currentIndex, showingStart]);

  return (
    <div className="replay-moves" aria-label="复原动作序列">
      {startingRotation && (
        <button
          type="button"
          ref={showingStart ? currentRef : undefined}
          className={showingStart ? "is-current" : "is-completed"}
          onClick={() => controller.seekToMove(-1)}
          title="计时开始时的握持朝向"
        >
          开局 {startingRotation}
        </button>
      )}
      {controller.moves.map((move, index) => (
        <button
          type="button"
          key={`${move.move}-${index}`}
          ref={!showingStart && index === currentIndex ? currentRef : undefined}
          className={
            showingStart ? "" : index === currentIndex
              ? "is-current"
              : index < currentIndex ? "is-completed" : ""
          }
          onClick={() => controller.seekToMove(index)}
          title={`${isCubeRotation(move.move) ? "整体转动 · " : isWideTurn(move.move) ? "双层转动 · " : ""}${formatTime(move.tMs, 3)}`}
        >
          {move.move}
        </button>
      ))}
    </div>
  );
}
