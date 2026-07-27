export interface ScrambleGenerator {
  generate(): Promise<string>;
}
