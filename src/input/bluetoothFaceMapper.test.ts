import { describe, expect, it } from "vitest";
import type { MoveInputEvent } from "../types/moves";
import { BluetoothFaceMapper } from "./bluetoothFaceMapper";

function event(move: string): MoveInputEvent {
  return {
    move,
    receivedAt: 0,
    source: "bluetooth",
  };
}

describe("BluetoothFaceMapper", () => {
  it("maps the yellow-center D sensor to world U after M2", () => {
    const mapper = new BluetoothFaceMapper();
    mapper.applySliceMove("M2");

    expect(mapper.mapEvent(event("D")).move).toBe("U");
    expect(mapper.mapEvent(event("D'")).move).toBe("U'");
    expect(mapper.mapEvent(event("U")).move).toBe("D");
    expect(mapper.mapEvent(event("F")).move).toBe("B");
    expect(mapper.mapEvent(event("B")).move).toBe("F");
  });

  it("updates center coordinates for M, S, and E in both directions", () => {
    const mapper = new BluetoothFaceMapper();

    mapper.applySliceMove("M");
    expect(mapper.mapEvent(event("U")).move).toBe("F");
    mapper.applySliceMove("M'");
    expect(mapper.getMapping()).toEqual({
      U: "U",
      D: "D",
      L: "L",
      R: "R",
      F: "F",
      B: "B",
    });

    mapper.applySliceMove("S");
    expect(mapper.mapEvent(event("U")).move).toBe("R");
    mapper.applySliceMove("S'");

    mapper.applySliceMove("E");
    expect(mapper.mapEvent(event("L")).move).toBe("F");
    mapper.applySliceMove("E'");
    expect(mapper.getMapping()).toEqual({
      U: "U",
      D: "D",
      L: "L",
      R: "R",
      F: "F",
      B: "B",
    });
  });

  it("restores the identity mapping on reset", () => {
    const mapper = new BluetoothFaceMapper();
    mapper.applySliceMove("M2");
    mapper.reset();
    expect(mapper.mapEvent(event("D2")).move).toBe("D2");
  });

  it("restores the configured fixed-orientation mapping on reset", () => {
    const mapper = new BluetoothFaceMapper({
      U: "D",
      D: "U",
      L: "R",
      R: "L",
      F: "B",
      B: "F",
    });
    expect(mapper.mapEvent(event("D")).move).toBe("U");
    mapper.applySliceMove("M");
    mapper.reset();
    expect(mapper.mapEvent(event("B'")).move).toBe("F'");
  });
});
