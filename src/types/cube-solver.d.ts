declare module "cube-solver" {
  type Solver = "kociemba" | "cross" | "eoline" | "fb" | "xcross";
  type Scrambler =
    | "3x3"
    | "2gll"
    | "cmll"
    | "corners"
    | "edges"
    | "lse"
    | "lsll"
    | "pll"
    | "zbll"
    | "zzls";

  interface CubeSolver {
    solve(scramble: string, type: Solver): string;
    initialize(solver: Solver): void;
    scramble(type?: Scrambler): string;
  }

  const cubeSolver: CubeSolver;
  export default cubeSolver;
}
