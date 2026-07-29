import type { SolveMethod } from "../types/records";

interface MethodSelectProps {
  method: SolveMethod;
  onChange(method: SolveMethod): void;
}

export function MethodSelect({
  method,
  onChange,
}: MethodSelectProps): React.JSX.Element {
  return (
    <label className="minimal-select method-select">
      <span>复原方法</span>
      <select
        aria-label="复原方法"
        value={method}
        onChange={(event) =>
          onChange(event.target.value as SolveMethod)
        }
      >
        <option value="cfop">CFOP</option>
        <option value="roux" disabled>
          Roux（暂未支持）
        </option>
        <option value="bld" disabled>
          盲拧（暂未支持）
        </option>
      </select>
    </label>
  );
}
