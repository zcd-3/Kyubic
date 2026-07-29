import type { InputMode } from "../types/input";

export function InputModeSelect({
  mode,
  disabled,
  onChange,
}: {
  mode: InputMode;
  disabled: boolean;
  onChange(mode: InputMode): void;
}): React.JSX.Element {
  return (
    <label className="minimal-select input-mode-select">
      <span>操作输入</span>
      <select
        value={mode}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.value as InputMode)
        }
      >
        <option value="keyboard">键盘操作</option>
        <option value="bluetooth">蓝牙智能魔方</option>
      </select>
    </label>
  );
}
