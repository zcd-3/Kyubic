import { describe, expect, it } from "vitest";
import { canConfigureSession, createInitialSession } from "./SolveSession";

describe("dialog entry availability", () => {
  it.each(["inspection", "solving", "correcting"] as const)("blocks suspending dialogs during %s", (status) => {
    const session = createInitialSession("ready");
    session.status = status;
    expect(canConfigureSession(session)).toBe(false);
  });
  it("blocks dialogs after any scramble progress, including the first half turn", () => {
    const session = createInitialSession("ready");
    session.scrambleLoadState = "ready";
    expect(canConfigureSession(session)).toBe(true);
    session.scrambleIndex = 1;
    expect(canConfigureSession(session)).toBe(false);
    session.scrambleIndex = 0;
    session.pendingScrambleMove = { receivedMoves: ["R"], target: "R2", startedAt: 0 };
    expect(canConfigureSession(session)).toBe(false);
  });
});
