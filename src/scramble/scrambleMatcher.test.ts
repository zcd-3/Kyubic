import { describe, expect, it } from "vitest";
import { matchScrambleInput } from "./scrambleMatcher";

describe("matchScrambleInput", () => {
  it("accepts a direct double turn", () => {
    expect(matchScrambleInput("R2", "R2", null, 100)).toEqual({
      type: "completed-token",
    });
  });

  it.each(["R", "R'"])(
    "accepts two same-direction quarter turns for R2: %s %s",
    (move) => {
      const first = matchScrambleInput("R2", move, null, 100);
      expect(first.type).toBe("pending-token");
      if (first.type !== "pending-token") {
        return;
      }
      expect(
        matchScrambleInput("R2", move, first.pending, 130),
      ).toEqual({ type: "completed-token" });
    },
  );

  it("does not silently accept a mismatched second quarter turn", () => {
    const first = matchScrambleInput("R2", "R", null, 100);
    expect(first.type).toBe("pending-token");
    if (first.type !== "pending-token") {
      return;
    }
    expect(matchScrambleInput("R2", "U", first.pending, 130)).toEqual({
      type: "wrong-move",
      deviationMoves: ["R", "U"],
    });
  });
});
