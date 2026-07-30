declare module "cube-solver" {
  type Solver = "kociemba" | "cross" | "eoline" | "fb" | "xcross";

  interface CubeSolver {
    solve(scramble: string, type: Solver): string;
    initialize(solver: Solver): void;
  }

  const cubeSolver: CubeSolver;
  export default cubeSolver;
}
