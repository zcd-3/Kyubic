import type { Face, MoveInputEvent } from "../types/moves";
import type { MoveInputAdapter } from "./MoveInputAdapter";

export const KEYBOARD_MOVE_KEYS: ReadonlySet<string> = new Set([
  "U",
  "D",
  "L",
  "R",
  "F",
  "B",
  "M",
  "S",
  "E",
]);

export class KeyboardMoveInput implements MoveInputAdapter {
  private readonly listeners = new Set<(event: MoveInputEvent) => void>();

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      return;
    }

    const face = event.key.toUpperCase();
    if (!KEYBOARD_MOVE_KEYS.has(face) || event.repeat) {
      return;
    }

    event.preventDefault();
    const move = `${face}${event.shiftKey ? "'" : ""}`;
    const inputEvent: MoveInputEvent = {
      move: move as `${Face}${string}`,
      receivedAt: performance.now(),
      source: "keyboard",
    };
    this.listeners.forEach((listener) => listener(inputEvent));
  };

  start(): void {
    window.addEventListener("keydown", this.handleKeyDown);
  }

  stop(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
  }

  subscribe(listener: (event: MoveInputEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
