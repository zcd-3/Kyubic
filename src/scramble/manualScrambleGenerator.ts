import { parseScramble } from "./scrambleParser";
import type { ScrambleGenerator } from "./ScrambleGenerator";

export class ManualScrambleGenerator implements ScrambleGenerator {
  constructor(private readonly value: string) {}

  async generate(): Promise<string> {
    return parseScramble(this.value)
      .map((token) => token.notation)
      .join(" ");
  }
}
