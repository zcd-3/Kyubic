import { useEffect, useRef, useState } from "react";
import { formatMacAddress } from "../input/bluetooth/moyuAiV10Identity";

export function MacAddressDialog({
  deviceName,
  initialMac,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  deviceName: string;
  initialMac?: string;
  busy: boolean;
  error: string | null;
  onCancel(): void;
  onConfirm(mac: string): void;
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mac, setMac] = useState(() =>
    formatMacAddress(initialMac ?? "").slice(0, 17),
  );

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="mac-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel();
        }
      }}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(mac);
        }}
      >
        <span className="eyebrow">安全配对</span>
        <h2>输入魔方 MAC 地址</h2>
        <p>
          已选择 <strong>{deviceName}</strong>。首次验证成功后，MAC
          会保存在当前浏览器中；以后选择同一设备时无需再次输入。
        </p>
        <label htmlFor="moyu-mac">MAC 地址</label>
        <input
          id="moyu-mac"
          autoFocus
          autoComplete="off"
          placeholder="AA:BB:CC:DD:EE:FF"
          value={mac}
          onChange={(event) =>
            setMac(formatMacAddress(event.target.value).slice(0, 17))
          }
        />
        <small>
          应用只发送初始化、状态与电量读取请求。清除本站数据后需要重新输入。
        </small>
        {error && <p className="dialog-error">{error}</p>}
        <div>
          <button type="button" disabled={busy} onClick={onCancel}>
            取消
          </button>
          <button
            type="submit"
            disabled={busy || mac.length !== 17}
          >
            {busy ? "正在验证…" : "连接"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
