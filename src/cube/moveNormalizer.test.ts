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

  it("rejects unsupported wide or slice moves", () => {
    expect(() => normalizeMove("Rw")).toThrow("不支持的转动");
    expect(() => normalizeMove("M")).toThrow("不支持的转动");
  });
});
