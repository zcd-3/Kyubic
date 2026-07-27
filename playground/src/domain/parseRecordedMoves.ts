import type { TimedMove } from "./replayTypes";

const TIMED_MOVE_PATTERN = /^(.+)\[(\d+)]$/;

export function normalizeNotation(notation: string): string {
  return notation;
}

export function parseRecordedMoves(value: string): TimedMove[] {
  const tokens = value.trim().split(/\s+/).filter(Boolean);

  const moves = tokens.map((token, index) => {
    const match = TIMED_MOVE_PATTERN.exec(token);

    if (!match) {
      throw new Error(`无法解析第 ${index + 1} 个转动：${token}`);
    }

    return {
      index,
      notation: normalizeNotation(match[1]),
      timestampMs: Number(match[2]),
    };
  });

  validateTimedMoves(moves);
  return moves;
}

export function validateTimedMoves(moves: TimedMove[]): void {
  if (moves.length === 0) {
    throw new Error("复原记录中没有可播放的转动");
  }

  for (let index = 0; index < moves.length; index += 1) {
    const move = moves[index];

    if (!Number.isFinite(move.timestampMs) || move.timestampMs < 0) {
      throw new Error(`第 ${index + 1} 个转动的时间戳无效`);
    }

    if (
      index > 0 &&
      move.timestampMs < moves[index - 1].timestampMs
    ) {
      throw new Error("转动时间戳不是单调递增");
    }
  }
}
