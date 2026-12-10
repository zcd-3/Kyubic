import { Object3D, Quaternion, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { createCubeOrientationView } from "./cubeOrientationView";
import { closestStartingRotations } from "./cubeRotationPose";

describe("cube orientation view", () => {
  it("follows a calibrated pose through changes to the rendered center frame", () => {
    const white = new Object3D();
    const green = new Object3D();
    const puzzle = Object.assign(new Object3D(), {
      pieces: { CENTERS: [white, new Object3D(), green] },
    });
    const setCenterFrame = (rotation: Quaternion) => {
      white.matrix.setPosition(new Vector3(0, 1, 0).applyQuaternion(rotation));
      green.matrix.setPosition(new Vector3(0, 0, 1).applyQuaternion(rotation));
    };

    const setup = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const initialPose = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 3);
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    const pose = initialPose.clone().multiply(turn);
    const scheduleRender = vi.fn();
    const view = createCubeOrientationView(puzzle, scheduleRender)!;
    setCenterFrame(setup);

    view.update(pose.toArray());
    expect(scheduleRender).not.toHaveBeenCalled();

    const calibration = view.calibrate(initialPose.toArray());
    expect(closestStartingRotations(calibration, initialPose.toArray(), "y'")).toEqual([]);
    expect(closestStartingRotations(calibration, pose.toArray(), "y'")).toEqual(["z"]);
    view.update(pose.toArray());
    const expected = setup.clone().multiply(turn);
    expect(puzzle.quaternion.clone().multiply(setup).angleTo(expected)).toBeCloseTo(0);
    expect(scheduleRender).toHaveBeenCalledOnce();

    const sliceFrame = turn.clone().multiply(setup);
    setCenterFrame(sliceFrame);
    view.refresh();
    expect(puzzle.quaternion.clone().multiply(sliceFrame).angleTo(expected)).toBeCloseTo(0);

    view.clear();
    view.update(pose.toArray());
    expect(puzzle.quaternion.angleTo(new Quaternion())).toBeCloseTo(0);
    expect(scheduleRender).toHaveBeenCalledTimes(2);
  });
});
