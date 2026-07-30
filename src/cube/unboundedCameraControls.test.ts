import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import {
  installUnboundedCameraControls,
  radiansForDrag,
  type UnboundedCamera,
} from "./unboundedCameraControls";

describe("unbounded camera drag", () => {
  it("maps one complete surface traversal to half a rotation", () => {
    expect(radiansForDrag(400, 400)).toBeCloseTo(Math.PI);
  });

  it("does not clamp repeated rotations", () => {
    expect(radiansForDrag(1200, 400)).toBeCloseTo(Math.PI * 3);
    expect(radiansForDrag(-800, 400)).toBeCloseTo(-Math.PI * 2);
  });

  it("keeps a rightward pointer drag mapped to negative yaw", () => {
    const listeners = new Map<
      string,
      (event: PointerEvent) => void
    >();
    const axisAngles: number[] = [];
    const surface = {
      style: { touchAction: "", cursor: "" },
      addEventListener(
        type: string,
        listener: (event: PointerEvent) => void,
      ) {
        listeners.set(type, listener);
      },
      removeEventListener() {},
      setPointerCapture() {},
      hasPointerCapture() {
        return false;
      },
      getBoundingClientRect() {
        return { width: 400, height: 400 };
      },
    } as unknown as HTMLElement;
    const vector = {
      clone() {
        return { ...this };
      },
      copy() {
        return this;
      },
      crossVectors() {
        return this;
      },
      lengthSq() {
        return 0;
      },
      normalize() {
        return this;
      },
      applyQuaternion() {
        return this;
      },
    };
    const quaternion = {
      clone() {
        return { ...this };
      },
      identity() {
        return this;
      },
      setFromAxisAngle(_axis: typeof vector, angle: number) {
        axisAngles.push(angle);
        return this;
      },
    };
    const camera = {
      position: { ...vector },
      up: { ...vector },
      quaternion,
      lookAt() {},
    } as unknown as UnboundedCamera;
    installUnboundedCameraControls(surface, camera, () => {});

    listeners.get("pointerdown")?.({
      button: 0,
      pointerId: 1,
      clientX: 200,
      clientY: 200,
      preventDefault() {},
    } as PointerEvent);
    listeners.get("pointermove")?.({
      pointerId: 1,
      clientX: 300,
      clientY: 200,
      preventDefault() {},
    } as PointerEvent);

    expect(axisAngles[0]).toBeCloseTo(-Math.PI / 4);
  });

  it("keeps horizontal drag screen-relative after turning the camera upside down", () => {
    const listeners = new Map<
      string,
      (event: PointerEvent) => void
    >();
    const surface = {
      style: { touchAction: "", cursor: "" },
      addEventListener(
        type: string,
        listener: (event: PointerEvent) => void,
      ) {
        listeners.set(type, listener);
      },
      removeEventListener() {},
      setPointerCapture() {},
      hasPointerCapture() {
        return false;
      },
      getBoundingClientRect() {
        return { width: 400, height: 400 };
      },
    } as unknown as HTMLElement;
    const camera = new PerspectiveCamera();
    camera.position.set(4, 4, 4);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    installUnboundedCameraControls(
      surface,
      camera as unknown as UnboundedCamera,
      () => {},
    );

    listeners.get("pointerdown")?.({
      button: 0,
      pointerId: 1,
      clientX: 200,
      clientY: 200,
      preventDefault() {},
    } as PointerEvent);
    listeners.get("pointermove")?.({
      pointerId: 1,
      clientX: 200,
      clientY: 600,
      preventDefault() {},
    } as PointerEvent);

    const viewDirection = camera.getWorldDirection(new Vector3());
    const screenRightPoint = new Vector3()
      .crossVectors(viewDirection, camera.up)
      .normalize();
    camera.updateMatrixWorld();
    const screenXBefore = screenRightPoint.clone().project(camera).x;
    listeners.get("pointermove")?.({
      pointerId: 1,
      clientX: 160,
      clientY: 600,
      preventDefault() {},
    } as PointerEvent);

    camera.updateMatrixWorld();
    const screenXAfter = screenRightPoint.clone().project(camera).x;
    expect(screenXAfter).toBeLessThan(screenXBefore);
  });
});
