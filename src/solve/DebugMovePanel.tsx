import type { MoveInputEvent } from "../types/moves";

const MOVES = [
  "R",
  "R'",
  "R2",
  "U",
  "U'",
  "U2",
  "F",
  "F'",
  "F2",
  "L",
  "L'",
  "L2",
  "D",
  "D'",
  "D2",
  "B",
  "B'",
  "B2",
  "M",
  "M'",
  "M2",
  "S",
  "S'",
  "S2",
  "E",
  "E'",
  "E2",
];

export function DebugMovePanel({
  onMove,
}: {
  onMove(event: MoveInputEvent): void;
}): React.JSX.Element {
  return (
    <details className="debug-panel">
      <summary>调试转动面板</summary>
      <div>
        {MOVES.map((move) => (
          <button
            type="button"
            key={move}
            onClick={() =>
              onMove({
                move,
                receivedAt: performance.now(),
                source: "debug-button",
              })
            }
          >
            {move}
          </button>
        ))}
      </div>
    </details>
  );
}
