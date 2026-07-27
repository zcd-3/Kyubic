import { randomScrambleForEvent } from "cubing/scramble";
import type { ScrambleGenerator } from "./ScrambleGenerator";

export class CubingScrambleGenerator implements ScrambleGenerator {
  async generate(): Promise<string> {
    return (await randomScrambleForEvent("333")).toString();
  }
}
