import { normalizeMove } from "../cube/moveNormalizer";
import type { PendingScrambleMove } from "../types/scramble";

export type ScrambleInputDecision =
  | { type: "completed-token" }
  | { type: "pending-token"; pending: PendingScrambleMove }
  | { type: "wrong-move"; deviationMoves: string[] };

export function matchScrambleInput(
  target: string,
  input: string,
  pending: PendingScrambleMove | null,
  receivedAt: number,
): ScrambleInputDecision {
  const targetMove = normalizeMove(target);
  const inputMove = normalizeMove(input);

  if (pending) {
    const first = normalizeMove(pending.receivedMoves[0]);
    if (
      inputMove.family === targetMove.family &&
      inputMove.amount === first.amount
    ) {
      return { type: "completed-token" };
    }

    return {
      type: "wrong-move",
      deviationMoves: [...pending.receivedMoves, inputMove.notation],
    };
  }

  if (
    targetMove.family === inputMove.family &&
    targetMove.amount === inputMove.amount
  ) {
    return { type: "completed-token" };
  }

  if (
    targetMove.amount === 2 &&
    targetMove.family === inputMove.family &&
    inputMove.amount !== 2
  ) {
    return {
      type: "pending-token",
      pending: {
        target,
        receivedMoves: [inputMove.notation],
        startedAt: receivedAt,
      },
    };
  }

  return {
    type: "wrong-move",
    deviationMoves: [inputMove.notation],
  };
}
