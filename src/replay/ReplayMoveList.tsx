import { useEffect, useRef } from "react";
import type { ReplayController } from "./replayController";
import type { SolveRecord } from "../types/records";
import { formatTime } from "./replayUtils";

export function ReplayMoveList({
  record,
  currentIndex,
  controller,
}: {
  record: SolveRecord;
  currentIndex: number;
  controller: ReplayController;
}): React.JSX.Element {
  const currentRef = useRef<HTMLButtonElement>(null);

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
  }, [currentIndex]);

  return (
    <div className="replay-moves" aria-label="复原动作序列">
      {record.moves.map((move, index) => (
        <button
          type="button"
          key={`${move.move}-${index}`}
          ref={index === currentIndex ? currentRef : undefined}
          className={
            index === currentIndex
              ? "is-current"
              : index < currentIndex
                ? "is-completed"
                : ""
          }
          onClick={() => controller.seekToMove(index)}
          title={formatTime(move.tMs, 3)}
        >
          {move.move}
        </button>
      ))}
    </div>
  );
}
