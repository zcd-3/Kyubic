import { Quaternion } from "three/src/math/Quaternion.js";
import { parseCubeRotation } from "../cube/cubeRotation";
import { cubeRotationOffsets } from "../cube/cubeRotationPose";
import type { CubeQuaternion } from "../types/input";
import type { CubeRotation } from "../types/moves";

const MAX_SAMPLE_GAP_MS = 125;
const HISTORY_MS = 650;
const ROTATION_SETTLE_MS = 24;
const OFF_AXIS_SETTLE_MS = 160;
const SLICE_MATCH_MARGIN_MS = 75;
const STILL_SAMPLE_MARGIN_MS = 25;
const RAD_PER_DEGREE = Math.PI / 180;
const ROTATION_TOLERANCE = 19 * RAD_PER_DEGREE;
const STILL_TOLERANCE = 16 * RAD_PER_DEGREE;
const SETTLED_TOLERANCE = 4 * RAD_PER_DEGREE;

interface PoseSample {
  at: number;
  pose: Quaternion;
}

export interface GyroPoseSample {
  orientation: CubeQuaternion;
  receivedAt: number;
}

interface SliceMotion {
  move: CubeRotation;
  firstAt: number;
  lastAt: number;
}

export interface GyroTurn {
  move: CubeRotation;
  at: number;
  startedAt: number;
  poseBefore: CubeQuaternion;
  sliceUses: number;
  sliceDirection?: CubeRotation;
}

function nearSlice(turn: GyroTurn, slice: SliceMotion): boolean {
  return slice.firstAt >= turn.startedAt - SLICE_MATCH_MARGIN_MS &&
    slice.lastAt <= turn.at + SLICE_MATCH_MARGIN_MS;
}

function supportsSlice(turn: GyroTurn, slice: SliceMotion): boolean {
  if (!nearSlice(turn, slice)) {
    return false;
  }
  const { axis, amount } = parseCubeRotation(turn.move);
  return amount === 2
    ? axis === parseCubeRotation(slice.move).axis &&
      turn.sliceUses < 2 &&
      (!turn.sliceDirection || turn.sliceDirection === slice.move)
    : turn.sliceUses === 0 && turn.move === slice.move;
}

function reserveTurn(turn: GyroTurn, slice: SliceMotion): void {
  turn.sliceUses += 1;
  turn.sliceDirection = slice.move;
}

export class BluetoothGyroTracker {
  private samples: PoseSample[] = [];
  private turns: GyroTurn[] = [];
  private pendingSlices: SliceMotion[] = [];
  private anchor: Quaternion | null = null;
  private motionStartedAt: number | null = null;
  private candidate: { move: CubeRotation; at: number } | null = null;
  private restingPose: PoseSample | null = null;
  private readonly offset = new Quaternion();

  reset(): void {
    this.samples = [];
    this.turns = [];
    this.pendingSlices = [];
    this.anchor = null;
    this.motionStartedAt = null;
    this.candidate = null;
    this.restingPose = null;
  }

  update(orientation: CubeQuaternion, at: number): GyroTurn | null {
    const pose = new Quaternion(...orientation);
    const previous = this.samples.at(-1);
    if (
      !Number.isFinite(pose.lengthSq()) || pose.lengthSq() < 0.49 ||
      !Number.isFinite(at) || (previous && at <= previous.at)
    ) {
      return null;
    }
    pose.normalize();
    if (previous && at - previous.at > MAX_SAMPLE_GAP_MS) {
      // A discontinuity gives us a new reference, rather than motion to replay.
      this.reset();
    }
    this.samples.push({ at, pose });
    while (this.samples[0].at < at - HISTORY_MS) {
      this.samples.shift();
    }
    while (this.turns.length && this.turns[0].at < at - HISTORY_MS) {
      this.turns.shift();
    }
    this.pendingSlices = this.pendingSlices.filter(
      (slice) => slice.lastAt >= at - HISTORY_MS,
    );

    this.anchor ??= pose;
    this.offset.copy(this.anchor).invert().multiply(pose);
    if (this.anchor.angleTo(pose) <= STILL_TOLERANCE) {
      this.motionStartedAt = null;
      this.candidate = null;
      this.restingPose = null;
      return null;
    }
    this.motionStartedAt ??= at;
    const turningTo = cubeRotationOffsets.find(
      ({ offset }) => this.offset.angleTo(offset) <= ROTATION_TOLERANCE,
    );
    if (!turningTo) {
      this.candidate = null;
      if (!this.restingPose || this.restingPose.pose.angleTo(pose) > SETTLED_TOLERANCE) {
        this.restingPose = { at, pose };
      } else if (at - this.restingPose.at >= OFF_AXIS_SETTLE_MS) {
        this.anchor = pose;
        this.motionStartedAt = null;
        this.restingPose = null;
      }
      return null;
    }
    this.restingPose = null;
    if (this.candidate?.move !== turningTo.move) {
      this.candidate = { move: turningTo.move, at };
      return null;
    }
    if (at - this.candidate.at < ROTATION_SETTLE_MS) {
      return null;
    }

    const turn: GyroTurn = {
      move: turningTo.move,
      at: this.candidate.at,
      startedAt: this.motionStartedAt,
      poseBefore: [this.anchor.x, this.anchor.y, this.anchor.z, this.anchor.w],
      sliceUses: 0,
    };
    this.anchor = pose;
    this.motionStartedAt = null;
    this.candidate = null;
    this.turns.push(turn);
    this.pendingSlices = this.pendingSlices.filter((slice) => {
      if (!supportsSlice(turn, slice)) {
        return true;
      }
      reserveTurn(turn, slice);
      return false;
    });
    return turn;
  }

  hasNearbyPose(at: number): boolean {
    return this.samples.some((sample) => Math.abs(sample.at - at) <= MAX_SAMPLE_GAP_MS);
  }

  poseAtOrBefore(at: number, before = Infinity): GyroPoseSample | null {
    const cutoff = Math.min(at, before);
    for (let index = this.samples.length - 1; index >= 0; index -= 1) {
      const sample = this.samples[index];
      if (sample.at <= at && sample.at < before) {
        return cutoff - sample.at <= MAX_SAMPLE_GAP_MS
          ? {
              orientation: [sample.pose.x, sample.pose.y, sample.pose.z, sample.pose.w],
              receivedAt: sample.at,
            }
          : null;
      }
    }
    return null;
  }

  findSliceTurn(slice: SliceMotion): GyroTurn | undefined {
    return this.turns
      .filter((turn) => supportsSlice(turn, slice))
      .sort((a, b) => Math.abs(a.at - slice.lastAt) - Math.abs(b.at - slice.lastAt))[0];
  }

  hasConflictingTurn(slice: SliceMotion): boolean {
    return this.turns.some((turn) =>
      turn.sliceUses === 0 && nearSlice(turn, slice) && !supportsSlice(turn, slice),
    );
  }

  reserveSlice(slice: SliceMotion, turn: GyroTurn | undefined): void {
    if (turn) {
      reserveTurn(turn, slice);
    } else if (this.hasNearbyPose(slice.firstAt)) {
      this.pendingSlices.push(slice);
    }
  }

  wasStill(firstAt: number, lastAt: number): boolean {
    const startBefore = firstAt - STILL_SAMPLE_MARGIN_MS;
    const endAfter = lastAt + STILL_SAMPLE_MARGIN_MS;
    let startIndex = -1;
    for (let i = 0; i < this.samples.length && this.samples[i].at <= startBefore; i += 1) {
      startIndex = i;
    }
    const endIndex = this.samples.findIndex((sample) => sample.at >= endAfter);
    if (startIndex === -1 || endIndex === -1) {
      return false;
    }
    const start = this.samples[startIndex];
    const end = this.samples[endIndex];
    return startBefore - start.at <= MAX_SAMPLE_GAP_MS &&
      end.at - endAfter <= MAX_SAMPLE_GAP_MS &&
      this.samples.slice(startIndex + 1, endIndex + 1).every((sample, index) =>
        sample.at - this.samples[startIndex + index].at <= MAX_SAMPLE_GAP_MS &&
        start.pose.angleTo(sample.pose) <= STILL_TOLERANCE,
      );
  }
}
