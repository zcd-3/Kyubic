export type ScrambleTokenStatus = "remaining" | "pending" | "completed";

export interface ScrambleToken {
  notation: string;
  status: ScrambleTokenStatus;
}

export interface PendingScrambleMove {
  target: string;
  receivedMoves: string[];
  startedAt: number;
}
