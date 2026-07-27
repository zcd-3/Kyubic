import type { MoveInputEvent } from "../types/moves";

export interface MoveInputAdapter {
  start(): void;
  stop(): void;
  subscribe(listener: (event: MoveInputEvent) => void): () => void;
}
