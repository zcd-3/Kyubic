interface QuaternionLike {
  clone(): QuaternionLike;
  identity(): QuaternionLike;
  setFromAxisAngle(axis: Vector3Like, angle: number): QuaternionLike;
}

interface Vector3Like {
  clone(): Vector3Like;
  copy(other: Vector3Like): Vector3Like;
  crossVectors(a: Vector3Like, b: Vector3Like): Vector3Like;
  lengthSq(): number;
  normalize(): Vector3Like;
  applyQuaternion(quaternion: QuaternionLike): Vector3Like;
}

export interface UnboundedCamera {
  position: Vector3Like;
  up: Vector3Like;
  quaternion: QuaternionLike;
  lookAt(x: number, y: number, z: number): void;
}

export function captureCameraViewReset(
  camera: UnboundedCamera,
  scheduleRender: () => void,
): () => void {
  const initialPosition = camera.position.clone();
  const initialUp = camera.up.clone();
  return () => {
    camera.position.copy(initialPosition);
    camera.up.copy(initialUp);
    camera.lookAt(0, 0, 0);
    scheduleRender();
  };
}

export function radiansForDrag(deltaPixels: number, surfaceSize: number): number {
  return (deltaPixels / Math.max(surfaceSize, 1)) * Math.PI;
}

function applyOrbitDelta(
  camera: UnboundedCamera,
  yawRadians: number,
  pitchRadians: number,
): void {
  const position = camera.position.clone();
  const up = camera.up.clone().normalize();
  const yawRotation = camera.quaternion
    .clone()
    .identity()
    .setFromAxisAngle(up, yawRadians);
  position.applyQuaternion(yawRotation);

  const pitchAxis = position
    .clone()
    .crossVectors(position, up)
    .normalize();
  if (pitchAxis.lengthSq() > 1e-10) {
    const pitchRotation = camera.quaternion
      .clone()
      .identity()
      .setFromAxisAngle(pitchAxis, pitchRadians);
    position.applyQuaternion(pitchRotation);
    up.applyQuaternion(pitchRotation).normalize();
  }

  camera.position.copy(position);
  camera.up.copy(up);
  camera.lookAt(0, 0, 0);
}

export function installUnboundedCameraControls(
  surface: HTMLElement,
  camera: UnboundedCamera,
  scheduleRender: () => void,
): () => void {
  let activePointerId: number | null = null;
  let lastClientX = 0;
  let lastClientY = 0;
  const previousTouchAction = surface.style.touchAction;
  const previousCursor = surface.style.cursor;

  const finishPointer = (event: PointerEvent): void => {
    if (event.pointerId !== activePointerId) {
      return;
    }
    if (surface.hasPointerCapture(event.pointerId)) {
      surface.releasePointerCapture(event.pointerId);
    }
    activePointerId = null;
    surface.style.cursor = "grab";
  };

  const handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || activePointerId !== null) {
      return;
    }
    activePointerId = event.pointerId;
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    surface.setPointerCapture(event.pointerId);
    surface.style.cursor = "grabbing";
    event.preventDefault();
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== activePointerId) {
      return;
    }
    const deltaX = event.clientX - lastClientX;
    const deltaY = event.clientY - lastClientY;
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    const rect = surface.getBoundingClientRect();
    const surfaceSize = Math.min(rect.width, rect.height);
    applyOrbitDelta(
      camera,
      -radiansForDrag(deltaX, surfaceSize),
      radiansForDrag(deltaY, surfaceSize),
    );
    scheduleRender();
    event.preventDefault();
  };

  const handleLostPointerCapture = (event: PointerEvent): void => {
    if (event.pointerId === activePointerId) {
      activePointerId = null;
      surface.style.cursor = "grab";
    }
  };

  surface.style.touchAction = "none";
  surface.style.cursor = "grab";
  surface.addEventListener("pointerdown", handlePointerDown);
  surface.addEventListener("pointermove", handlePointerMove);
  surface.addEventListener("pointerup", finishPointer);
  surface.addEventListener("pointercancel", finishPointer);
  surface.addEventListener("lostpointercapture", handleLostPointerCapture);

  return () => {
    surface.style.touchAction = previousTouchAction;
    surface.style.cursor = previousCursor;
    surface.removeEventListener("pointerdown", handlePointerDown);
    surface.removeEventListener("pointermove", handlePointerMove);
    surface.removeEventListener("pointerup", finishPointer);
    surface.removeEventListener("pointercancel", finishPointer);
    surface.removeEventListener(
      "lostpointercapture",
      handleLostPointerCapture,
    );
  };
}
