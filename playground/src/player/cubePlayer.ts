import { TwistyPlayer } from "cubing/twisty";
import type { ReplayData } from "../domain/replayTypes";

export async function createCubePlayer(
  replay: ReplayData,
): Promise<TwistyPlayer> {
  try {
    const player = new TwistyPlayer({
      puzzle: "3x3x3",
      experimentalSetupAlg: replay.scramble,
      alg: replay.moveAlg,
      controlPanel: "none",
      background: "none",
      hintFacelets: "none",
    });

    player.pause();
    await player.experimentalModel.indexer.get();
    return player;
  } catch {
    throw new Error("3D 魔方无法解析本次复原的转动记号");
  }
}
