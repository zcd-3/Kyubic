import { describe, expect, it } from "vitest";
import { radiansForDrag } from "./unboundedCameraControls";

describe("unbounded camera drag", () => {
  it("maps one complete surface traversal to half a rotation", () => {
    expect(radiansForDrag(400, 400)).toBeCloseTo(Math.PI);
  });

  it("does not clamp repeated rotations", () => {
    expect(radiansForDrag(1200, 400)).toBeCloseTo(Math.PI * 3);
    expect(radiansForDrag(-800, 400)).toBeCloseTo(-Math.PI * 2);
  });
});
