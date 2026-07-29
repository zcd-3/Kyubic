import { useEffect, useRef, useState } from "react";
import { ManualScrambleGenerator } from "../scramble/manualScrambleGenerator";

export function ManualScrambleDialog({
  onCancel,
  onConfirm,
}: {
  onCancel(): void;
  onConfirm(scramble: string): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const submit = async (): Promise<void> => {
    setError(null);
    try {
      const scramble = await new ManualScrambleGenerator(value).generate();
      if (!scramble) {
        throw new Error("请输入打乱");
      }
      onConfirm(scramble);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "打乱格式无效",
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="manual-scramble-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2>Manual 打乱</h2>
        <label htmlFor="manual-scramble">打乱字符串</label>
        <input
          id="manual-scramble"
          autoFocus
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        {error ? <p className="dialog-error">{error}</p> : null}
        <div>
          <button type="button" onClick={onCancel}>
            取消
          </button>
          <button type="submit">使用</button>
        </div>
      </form>
    </dialog>
  );
}
