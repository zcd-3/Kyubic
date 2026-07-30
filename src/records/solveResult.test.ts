import { describe, expect, it } from "vitest";
import type { SolveRecord } from "../types/records";
import { getSolveGroup } from "./solveResult";

describe("solve record groups", () => {
  it("places legacy and invalid records in group 1", () => {
    expect(getSolveGroup({} as SolveRecord)).toBe(1);
    expect(getSolveGroup({ group: 9 } as unknown as SolveRecord)).toBe(1);
  });

  it("keeps explicit groups from 1 through 5", () => {
    for (const group of [1, 2, 3, 4, 5] as const) {
      expect(getSolveGroup({ group } as SolveRecord)).toBe(group);
    }
  });
});
