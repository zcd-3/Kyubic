import { wideTurnFromParts } from "../cube/wideTurn";
import { BluetoothFaceMapper } from "../input/bluetoothFaceMapper";
import type { GyroTurn } from "../input/bluetoothGyroTracker";
import { combineDoubleTurn } from "../input/moveInputCombiner";
import type { OuterFace } from "../orientation/fixedOrientation";
import type { CubeRotation, TimedMove } from "../types/moves";

export const WIDE_TURN_PAIR_WINDOW_MS = 60;

interface LayerEvent {
  kind: "layer";
  layer: TimedMove;
  layerIndex: number;
  at: number;
}

interface RotationEvent {
  kind: "rotation";
  turn: GyroTurn;
  at: number;
}

interface WideMatch {
  layer: TimedMove;
  firstLayer: number;
  lastLayer: number;
  rotation: CubeRotation;
  turn: GyroTurn;
}

export function fittedLayerTime(layer: TimedMove, startedAt: number): number {
  const fitted = startedAt + layer.tMs;
  // A notification can contain several turns made at different times.
  return Math.min(layer.hostReceivedAtMs ?? fitted, fitted);
}

export function matchBluetoothWideTurns({
  layerTurns,
  gyroTurns,
  startedAt,
  endedAt,
  initialPoseAt,
  initialMapping,
  automatic,
}: {
  layerTurns: readonly TimedMove[];
  gyroTurns: readonly GyroTurn[];
  startedAt: number;
  endedAt: number;
  initialPoseAt: number;
  initialMapping?: Readonly<Record<OuterFace, OuterFace>>;
  automatic: boolean;
}): WideMatch[] {
  const events: Array<LayerEvent | RotationEvent> = [
    ...gyroTurns.map((turn): RotationEvent => ({ kind: "rotation", turn, at: turn.at })),
    ...layerTurns.map((layer, layerIndex): LayerEvent => ({
      kind: "layer", layer, layerIndex, at: fittedLayerTime(layer, startedAt),
    })),
  ].sort((left, right) => left.at - right.at);
  const frame = new BluetoothFaceMapper(initialMapping);
  const candidates: Array<WideMatch & { gap: number }> = [];
  for (const [index, event] of events.entries()) {
    if (event.kind === "layer") {
      frame.applySliceMove(event.layer.move);
      continue;
    }
    const { turn } = event;
    const rotation = frame.mapRotation(turn.move);
    // A half turn can straddle its two quarter-turn notifications.
    const maxLayers = rotation.endsWith("2") ? 2 : 1;
    for (let count = 1; count <= maxLayers; count += 1) {
      for (let start = Math.max(0, index - count); start <= index; start += 1) {
        const neighbors = events.slice(start, start + count + 1)
          .filter((item) => item.kind === "layer");
        if (neighbors.length !== count || neighbors.some(({ layer }) => layer.source !== "bluetooth")) {
          continue;
        }
        const first = neighbors[0];
        const last = neighbors[neighbors.length - 1];
        const gap = Math.abs(last.at - turn.at);
        if (gap > WIDE_TURN_PAIR_WINDOW_MS || first.at < turn.startedAt - WIDE_TURN_PAIR_WINDOW_MS) {
          continue;
        }
        const beforeStart = turn.at < startedAt || turn.at <= initialPoseAt;
        if (beforeStart && !(automatic && first.layerIndex === 0)) {
          continue;
        }
        if (turn.at > endedAt && !(
          automatic && last.layerIndex === layerTurns.length - 1 && turn.startedAt <= last.at
        )) {
          continue;
        }
        const layer = count === 1 ? first.layer : combineDoubleTurn(first.layer, last.layer);
        if (layer && wideTurnFromParts(rotation, layer.move)) {
          candidates.push({
            layer, firstLayer: first.layerIndex, lastLayer: last.layerIndex, rotation, turn, gap,
          });
        }
      }
    }
  }

  const matches: WideMatch[] = [];
  const usedTurns = new Set<GyroTurn>();
  const usedLayers = new Set<number>();
  for (const candidate of candidates.sort((left, right) => left.gap - right.gap)) {
    const { firstLayer, lastLayer, turn } = candidate;
    if (usedTurns.has(turn) || usedLayers.has(firstLayer) || usedLayers.has(lastLayer)) {
      continue;
    }
    usedTurns.add(turn);
    usedLayers.add(firstLayer);
    usedLayers.add(lastLayer);
    matches.push(candidate);
  }
  return matches;
}
