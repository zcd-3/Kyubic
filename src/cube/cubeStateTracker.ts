import type { KPattern, KPuzzle } from "cubing/kpuzzle";
import { puzzles } from "cubing/puzzles";
import type { CubeState } from "./cubeTypes";

export interface CubeStateTracker {
  reset(): void;
  applyMove(move: string): void;
  applyAlg(alg: string): void;
  isSolved(): boolean;
  matchesScramble(scramble: string): boolean;
  matchesAlg(alg: string): boolean;
  cloneState(): CubeState;
  cloneSolvedState(): CubeState;
}

class CubingCubeStateTracker implements CubeStateTracker {
  private pattern: KPattern;

  constructor(private readonly kpuzzle: KPuzzle) {
    this.pattern = kpuzzle.defaultPattern();
  }

  reset(): void {
    this.pattern = this.kpuzzle.defaultPattern();
  }

  applyMove(move: string): void {
    this.pattern = this.pattern.applyMove(move);
  }

  applyAlg(alg: string): void {
    this.pattern = this.pattern.applyAlg(alg);
  }

  isSolved(): boolean {
    return this.pattern.experimentalIsSolved({
      ignorePuzzleOrientation: true,
      ignoreCenterOrientation: true,
    });
  }

  matchesScramble(scramble: string): boolean {
    return this.matchesAlg(scramble);
  }

  matchesAlg(alg: string): boolean {
    const expected = this.kpuzzle.defaultPattern().applyAlg(alg);
    return this.pattern.isIdentical(expected);
  }

  cloneState(): CubeState {
    return this.pattern;
  }

  cloneSolvedState(): CubeState {
    return this.kpuzzle.defaultPattern();
  }
}

export async function createCubeStateTracker(): Promise<CubeStateTracker> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  return new CubingCubeStateTracker(kpuzzle);
}
