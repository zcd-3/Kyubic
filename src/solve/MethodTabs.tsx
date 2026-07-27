import type { SolveMethod } from "../types/records";

interface MethodTabsProps {
  method: SolveMethod;
  onChange(method: SolveMethod): void;
}

export function MethodTabs({
  method,
  onChange,
}: MethodTabsProps): React.JSX.Element {
  return (
    <nav className="method-tabs" aria-label="复原方法">
      <button
        type="button"
        className={method === "cfop" ? "is-active" : ""}
        onClick={() => onChange("cfop")}
      >
        <span>01</span>
        CFOP
      </button>
      <button type="button" disabled>
        <span>02</span>
        Roux
        <small>暂未支持</small>
      </button>
      <button type="button" disabled>
        <span>03</span>
        盲拧
        <small>暂未支持</small>
      </button>
    </nav>
  );
}
