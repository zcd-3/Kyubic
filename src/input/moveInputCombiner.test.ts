import { describe, expect, it } from "vitest";
import type { MoveInputEvent, TimedMove } from "../types/moves";
import {
  combineDoubleTurn,
  combineSimultaneousSliceMoves,
} from "./moveInputCombiner";

function bluetoothEvent(
  move: string,
  effectiveAt: number,
  sequence: number,
): MoveInputEvent {
  return {
    move,
    receivedAt: 1000,
    effectiveAt,
    source: "bluetooth",
    sequence,
  };
}

function timedMove(move: string, tMs: number, index: number): TimedMove {
  return {
    move,
    tMs,
    index,
    source: "bluetooth",
  };
}

describe("moveInputCombiner", () => {
  it("combines same-direction quarter turns into one logical double turn", () => {
    expect(
      combineDoubleTurn(
        timedMove("U", 100, 0),
        timedMove("U", 240, 1),
      ),
    ).toMatchObject({ move: "U2", tMs: 240, index: 0 });
    expect(
      combineDoubleTurn(
        timedMove("U'", 100, 0),
        timedMove("U'", 240, 1),
      ),
    ).toMatchObject({ move: "U2", tMs: 240, index: 0 });
  });

  it("does not merge opposite, different, or distant turns", () => {
    expect(
      combineDoubleTurn(
        timedMove("U", 100, 0),
        timedMove("U'", 140, 1),
      ),
    ).toBeNull();
    expect(
      combineDoubleTurn(
        timedMove("U", 100, 0),
        timedMove("R", 140, 1),
      ),
    ).toBeNull();
    expect(
      combineDoubleTurn(
        timedMove("U", 100, 0),
        timedMove("U", 400, 1),
      ),
    ).toBeNull();
  });

  it("infers M, S, and E turns from simultaneous Bluetooth outer-layer moves", () => {
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("R", 100, 1),
        bluetoothEvent("L'", 130, 2),
      ),
    ).toMatchObject({ move: "M", effectiveAt: 130, sequence: 2 });
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("L", 200, 3),
        bluetoothEvent("R'", 220, 4),
      ),
    ).toMatchObject({ move: "M'", effectiveAt: 220, sequence: 4 });
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("F'", 300, 5),
        bluetoothEvent("B", 320, 6),
      ),
    ).toMatchObject({ move: "S", effectiveAt: 320, sequence: 6 });
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("B'", 400, 7),
        bluetoothEvent("F", 420, 8),
      ),
    ).toMatchObject({ move: "S'", effectiveAt: 420, sequence: 8 });
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("U", 500, 9),
        bluetoothEvent("D'", 520, 10),
      ),
    ).toMatchObject({ move: "E", effectiveAt: 520, sequence: 10 });
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("D", 600, 11),
        bluetoothEvent("U'", 620, 12),
      ),
    ).toMatchObject({ move: "E'", effectiveAt: 620, sequence: 12 });
  });

  it("accepts a slice pair up to the 125 ms time limit", () => {
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("R", 100, 1),
        bluetoothEvent("L'", 225, 2),
      ),
    ).toMatchObject({ move: "M" });
    expect(
      combineSimultaneousSliceMoves(
        bluetoothEvent("R", 100, 1),
        bluetoothEvent("L'", 226, 2),
      ),
    ).toBeNull();
  });
});
