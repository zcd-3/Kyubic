import { describe, expect, it } from "vitest";
import { movesMatch, normalizeMove } from "./moveNormalizer";

describe("moveNormalizer", () => {
  it("preserves prime and double notation", () => {
    expect(normalizeMove("R'")).toEqual({
      family: "R",
      amount: -1,
      notation: "R'",
    });
    expect(normalizeMove("R2'")).toEqual({
      family: "R",
      amount: 2,
      notation: "R2'",
    });
  });

  it("treats double turns as equivalent without erasing notation", () => {
    expect(movesMatch("U2", "U2'")).toBe(true);
    expect(movesMatch("U", "U'")).toBe(false);
  });

  it("accepts M, S, and E slice moves and rejects unsupported wide moves", () => {
    expect(normalizeMove("M")).toEqual({
      family: "M",
      amount: 1,
      notation: "M",
    });
    expect(normalizeMove("M'")).toEqual({
      family: "M",
      amount: -1,
      notation: "M'",
    });
    expect(normalizeMove("M2")).toEqual({
      family: "M",
      amount: 2,
      notation: "M2",
    });
    expect(normalizeMove("S'")).toEqual({
      family: "S",
      amount: -1,
      notation: "S'",
    });
    expect(normalizeMove("E2")).toEqual({
      family: "E",
      amount: 2,
      notation: "E2",
    });
    expect(() => normalizeMove("Rw")).toThrow("不支持的转动");
  });
});
