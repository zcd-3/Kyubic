import { Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import { NoopSolveRepository } from "../records/NoopSolveRepository";
import { isValidSolveRecord } from "../records/validateSolveRecord";
import { replayMoves } from "../replay/replayMoves";
import type { CubeQuaternion } from "../types/input";
import type { SolveRecord } from "../types/records";
import {
  createSolveSessionController,
  SCRAMBLE_SETTLE_DELAY_MS,
} from "./solveSessionController";

const HOME = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.8);
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

function pose(axis: Vector3, degrees: number): Quaternion {
  return HOME.clone().multiply(
    new Quaternion().setFromAxisAngle(axis, degrees * Math.PI / 180),
  );
}

async function startBluetoothSolve({
  manualTimerEnabled = true,
  startManualImmediately = true,
  alignment = null,
  scramble = ["R"],
}: {
  manualTimerEnabled?: boolean;
  startManualImmediately?: boolean;
  alignment?: CubeQuaternion | null;
  scramble?: string[];
} = {}) {
  const tracker = await createCubeStateTracker();
  const records: SolveRecord[] = [];
  const controller = createSolveSessionController(
    tracker,
    new NoopSolveRepository(),
    { onRecordCreated: (record) => records.push(record), onRecordSaved() {} },
    undefined,
    { initialInputMode: "bluetooth", manualTimerEnabled },
  );
  const move = (turn: string, deviceTime?: number, effectiveAt?: number) => {
    controller.handleInput({
      move: turn,
      source: "bluetooth",
      receivedAt: performance.now(),
      sourceTimestampMs: deviceTime,
      effectiveAt,
    });
  };
  const gyro = (orientation: Quaternion) => {
    controller.handleBluetoothOrientation(orientation.toArray(), performance.now());
  };
  controller.setBluetoothOrientationAlignment(alignment);
  controller.beginScramble(scramble.join(" "));
  scramble.forEach((turn) => move(turn));
  await vi.advanceTimersByTimeAsync(SCRAMBLE_SETTLE_DELAY_MS);
  const startImmediately = manualTimerEnabled && startManualImmediately;
  if (startImmediately) {
    controller.startManualTimer();
  }
  expect(controller.getState().status).toBe(startImmediately ? "solving" : "inspection");
  return { controller, tracker, records, move, gyro };
}

describe("Bluetooth gyro solve recording", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stores the calibrated pose at a manual start without counting that rotation twice", async () => {
    const { controller, records, move, gyro, tracker } = await startBluetoothSolve({
      startManualImmediately: false,
      alignment: HOME.clone().invert().toArray(),
    });
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(40);
    const held = pose(Y, -90);
    gyro(held);
    controller.startManualTimer();
    await vi.advanceTimersByTimeAsync(30);
    gyro(held);
    move("R'");
    await vi.advanceTimersByTimeAsync(90);
    controller.stopManualTimer();

    const record = records[0];
    expect(record.outcome).toBe("completed");
    expect(record.initialRotations).toEqual(["y"]);
    expect(record.rotations).toBeUndefined();
    expect(isValidSolveRecord(record)).toBe(true);
    expect(replayMoves(record).map((turn) => turn.move)).toEqual(["F'"]);
    const solved = tracker.cloneSolvedState();
    expect(solved.applyAlg("R y F'").isIdentical(solved.applyMove("y"))).toBe(true);
    controller.destroy();
  });

  it("captures the inspection pose before the core movement of the first timed slice", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve({
      manualTimerEnabled: false,
      alignment: HOME.clone().invert().toArray(),
    });
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(30);
    const held = pose(Y, -90);
    gyro(held);
    await vi.advanceTimersByTimeAsync(30);
    gyro(held);
    await vi.advanceTimersByTimeAsync(30);
    const slicePose = held.clone().multiply(new Quaternion().setFromAxisAngle(X, Math.PI / 2));
    gyro(slicePose);
    await vi.advanceTimersByTimeAsync(5);
    move("R");
    await vi.advanceTimersByTimeAsync(10);
    move("L'");
    await vi.advanceTimersByTimeAsync(25);
    gyro(slicePose);
    controller.markDnf();

    expect(records[0].initialRotations).toEqual(["y"]);
    expect(records[0].solutionAlg).toBe("M");
    expect(records[0].rotations).toBeUndefined();
    expect(replayMoves(records[0]).map((turn) => turn.move)).toEqual(["S'"]);
    controller.destroy();
  });

  it.each([false, true])("uses gyro availability %s to interpret a 120 ms U and D prime pair", async (withGyro) => {
    const { controller, records, move, gyro } = await startBluetoothSolve();
    if (withGyro) gyro(HOME);
    await vi.advanceTimersByTimeAsync(40);
    move("U", 1000);
    await vi.advanceTimersByTimeAsync(65);
    if (withGyro) gyro(HOME);
    await vi.advanceTimersByTimeAsync(65);
    move("D'", 1120);
    await vi.advanceTimersByTimeAsync(30);
    if (withGyro) gyro(HOME);
    controller.stopManualTimer();

    expect(records[0].solutionAlg).toBe(withGyro ? "U D'" : "E");
    expect(records[0].rotations).toBeUndefined();
    controller.destroy();
  });

  it("waits for gyro confirmation of a slice and remaps subsequent Bluetooth faces", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(40);
    gyro(pose(X, 34));
    await vi.advanceTimersByTimeAsync(5);
    move("R", 1000);
    await vi.advanceTimersByTimeAsync(70);
    move("L'", 1070);
    await vi.advanceTimersByTimeAsync(10);
    gyro(pose(X, 90));
    await vi.advanceTimersByTimeAsync(5);
    move("U", 1085);
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(X, 90));
    controller.stopManualTimer();

    expect(records[0].solutionAlg).toBe("M F");
    expect(records[0].rotations).toBeUndefined();
    controller.destroy();
  });

  it.each([
    { slice: "E", first: "U", second: "D'", axis: Y, angle: 90 },
    { slice: "S", first: "F'", second: "B", axis: Z, angle: -90 },
  ])("records a genuine $slice only once when the gyro also measures it", async ({
    slice, first, second, axis, angle,
  }) => {
    const { controller, records, move, gyro } = await startBluetoothSolve();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(35);
    gyro(pose(axis, angle * 0.4));
    await vi.advanceTimersByTimeAsync(20);
    move(first, 1000);
    move(second, 1002);
    await vi.advanceTimersByTimeAsync(10);
    gyro(pose(axis, angle));
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(axis, angle));
    controller.stopManualTimer();

    expect(records[0].solutionAlg).toBe(slice);
    expect(records[0].rotations).toBeUndefined();
    controller.destroy();
  });

  it("uses a half-turn pose to confirm two slice pairs without recording an x2", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(X, 53));
    move("R");
    await vi.advanceTimersByTimeAsync(20);
    move("L'");
    await vi.advanceTimersByTimeAsync(40);
    gyro(pose(X, 148));
    move("L'");
    await vi.advanceTimersByTimeAsync(10);
    move("R");
    gyro(pose(X, 180));
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(X, 180));
    controller.stopManualTimer();

    expect(records[0].solutionAlg).toBe("M2");
    expect(records[0].rotations).toBeUndefined();
    controller.destroy();
  });

  it("keeps a mismatched gyro rotation separate from the two outer turns", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(Z, -45));
    await vi.advanceTimersByTimeAsync(20);
    move("U");
    await vi.advanceTimersByTimeAsync(10);
    move("D'");
    gyro(pose(Z, -90));
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(Z, -90));
    await vi.advanceTimersByTimeAsync(80);
    controller.stopManualTimer();

    expect(records[0].solutionAlg).toBe("U D'");
    expect(records[0].rotations).toMatchObject([{ move: "z" }]);
    controller.destroy();
  });

  it("keeps a standalone x between layer turns and replays the following turn in the new frame", async () => {
    const { controller, tracker, records, move, gyro } = await startBluetoothSolve();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(40);
    move("U");
    await vi.advanceTimersByTimeAsync(35);
    gyro(pose(X, -40));
    await vi.advanceTimersByTimeAsync(25);
    gyro(pose(X, -90));
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(X, -90));
    await vi.advanceTimersByTimeAsync(40);
    move("U");
    await vi.advanceTimersByTimeAsync(30);
    controller.stopManualTimer();

    const record = records[0];
    expect(record.solutionAlg).toBe("U U");
    expect(record.rotations).toEqual([{ move: "x", tMs: 100, beforeMoveIndex: 1 }]);
    expect(record.steps.reduce((total, step) => total + step.moveCount, 0)).toBe(2);
    expect(isValidSolveRecord(record)).toBe(true);
    const sequence = replayMoves(record).map((turn) => turn.move).join(" ");
    expect(sequence).toBe("U x B");
    expect(tracker.cloneSolvedState().applyAlg(`R ${sequence}`).isIdentical(
      tracker.cloneSolvedState().applyAlg("R U U x"),
    )).toBe(true);
    controller.destroy();
  });

  it("keeps rotations during an automatic solve and excludes motion after its last turn", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve({ manualTimerEnabled: false });
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(40);
    move("U");
    await vi.advanceTimersByTimeAsync(60);
    const x = pose(X, -90);
    gyro(x);
    await vi.advanceTimersByTimeAsync(30);
    gyro(x);
    await vi.advanceTimersByTimeAsync(30);
    move("U'");
    await vi.advanceTimersByTimeAsync(50);
    move("R'");
    await vi.advanceTimersByTimeAsync(40);
    const putDown = x.clone().multiply(new Quaternion().setFromAxisAngle(Z, -Math.PI / 2));
    gyro(putDown);
    await vi.advanceTimersByTimeAsync(30);
    gyro(putDown);
    await vi.runAllTimersAsync();

    expect(records[0].outcome).toBe("completed");
    expect(records[0].durationMs).toBe(170);
    expect(records[0].rotations).toEqual([{ move: "x", tMs: 60, beforeMoveIndex: 1 }]);
    controller.destroy();
  });

  it.each([
    { gap: 60, layer: "L", replay: ["r", "B"] },
    { gap: 61, layer: "L", replay: ["x", "L", "B"] },
    { gap: 60, layer: "L'", replay: ["x", "L'", "B"] },
  ])("uses time and direction to match x with $layer at $gap ms", async ({ gap, layer, replay }) => {
    const { controller, records, move, gyro, tracker } = await startBluetoothSolve();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(30);
    const turned = pose(X, -90);
    gyro(turned);
    await vi.advanceTimersByTimeAsync(30);
    gyro(turned);
    await vi.advanceTimersByTimeAsync(gap - 30);
    move(layer);
    await vi.advanceTimersByTimeAsync(30);
    move("U");
    controller.stopManualTimer();

    const record = records[0];
    expect(record.solutionAlg).toBe(`${layer} U`);
    expect(isValidSolveRecord(record)).toBe(true);
    const actual = replayMoves(record).map((event) => event.move);
    expect(actual).toEqual(replay);
    const cube = tracker.cloneSolvedState();
    expect(cube.applyAlg(actual.join(" ")).isIdentical(cube.applyAlg(`x ${layer} B`))).toBe(true);
    controller.destroy();
  });

  it("uses the fitted layer time when a notification contains an older turn", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve();
    const startedAt = performance.now();
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(110);
    const turned = pose(X, -90);
    gyro(turned);
    await vi.advanceTimersByTimeAsync(20);
    move("L", 1000, startedAt + 30);
    move("U", 1100, startedAt + 130);
    await vi.advanceTimersByTimeAsync(10);
    gyro(turned);
    controller.stopManualTimer();

    expect(replayMoves(records[0]).map((event) => event.move)).toEqual(["L", "x", "B"]);
    controller.destroy();
  });

  it("keeps a first wide turn separate from the calibrated inspection grip", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve({
      manualTimerEnabled: false,
      alignment: HOME.clone().invert().toArray(),
    });
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(40);
    const held = pose(Y, -90);
    gyro(held);
    await vi.advanceTimersByTimeAsync(30);
    gyro(held);
    await vi.advanceTimersByTimeAsync(30);
    const wide = held.clone().multiply(new Quaternion().setFromAxisAngle(X, -Math.PI / 2));
    gyro(wide);
    await vi.advanceTimersByTimeAsync(25);
    move("L");
    await vi.advanceTimersByTimeAsync(5);
    gyro(wide);
    await vi.advanceTimersByTimeAsync(30);
    move("U");
    controller.markDnf();

    const record = records[0];
    expect(record.initialRotations).toEqual(["y"]);
    expect(record.rotations).toEqual([{ move: "x", tMs: 0, beforeMoveIndex: 0, wideTurn: true }]);
    expect(replayMoves(record).map((event) => event.move)).toEqual(["f", "R"]);
    controller.destroy();
  });

  it("forms a final r2 even if the half-turn pose arrives after the last layer packet", async () => {
    const { controller, records, move, gyro } = await startBluetoothSolve({
      manualTimerEnabled: false,
      scramble: ["L", "L"],
    });
    gyro(HOME);
    await vi.advanceTimersByTimeAsync(30);
    gyro(pose(X, -40));
    await vi.advanceTimersByTimeAsync(15);
    move("L");
    await vi.advanceTimersByTimeAsync(45);
    move("L");
    await vi.advanceTimersByTimeAsync(5);
    move("U");
    expect(records).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(25);
    const halfTurn = pose(X, -180);
    gyro(halfTurn);
    await vi.advanceTimersByTimeAsync(30);
    gyro(halfTurn);
    await vi.runAllTimersAsync();

    const record = records[0];
    expect(record.outcome).toBe("completed");
    expect(record.durationMs).toBe(45);
    expect(record.solutionAlg).toBe("L2");
    expect(record.rotations).toEqual([{ move: "x2", tMs: 45, beforeMoveIndex: 0, wideTurn: true }]);
    expect(replayMoves(record).map((event) => event.move)).toEqual(["r2"]);
    expect(isValidSolveRecord(record)).toBe(true);
    controller.destroy();
  });
});
