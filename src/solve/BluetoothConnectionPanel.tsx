import { useEffect, useRef, useState } from "react";
import {
  MoyuAiV10Input,
  type MoyuInputSnapshot,
} from "../input/bluetooth/MoyuAiV10Input";
import type { SolveSessionController } from "../session/solveSessionController";
import { MacAddressDialog } from "./MacAddressDialog";

const LABELS: Partial<Record<MoyuInputSnapshot["connectionState"], string>> = {
  idle: "尚未连接",
  "requesting-device": "等待选择设备",
  "awaiting-mac": "等待 MAC 地址",
  connecting: "正在安全验证",
  synchronizing: "正在同步状态",
  connected: "已连接",
  disconnected: "连接已断开",
  error: "连接失败",
  unsupported: "浏览器不支持",
};

export function BluetoothConnectionPanel({
  controller,
}: {
  controller: SolveSessionController;
}): React.JSX.Element {
  const inputRef = useRef<MoyuAiV10Input | null>(null);
  if (!inputRef.current) {
    inputRef.current = new MoyuAiV10Input();
  }
  const input = inputRef.current;
  const [snapshot, setSnapshot] = useState(input.getSnapshot());
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [macDialogRequested, setMacDialogRequested] = useState(false);
  const [macDialogInitialValue, setMacDialogInitialValue] =
    useState("");
  const wasConnected = useRef(false);
  const previousSessionStatus = useRef(
    controller.getState().status,
  );

  useEffect(() => {
    input.start();
    const unsubscribeMove = input.subscribe((event) =>
      controller.handleInput(event),
    );
    const unsubscribeState = input.subscribeState((next) => {
      setSnapshot(next);
      controller.setBluetoothConnection(
        next.connectionState,
        next.device,
      );
      if (
        wasConnected.current &&
        ["disconnected", "error"].includes(next.connectionState) &&
        (() => {
          const session = controller.getState();
          return (
            session.status !== "ready" ||
            session.scrambleIndex > 0
          );
        })()
      ) {
        controller.invalidateInputStream(
          next.error ?? "蓝牙连接在记录过程中断开",
          next.droppedPacketCount,
        );
      }
      wasConnected.current = next.connectionState === "connected";
    });
    const unsubscribeSession = controller.subscribe((session) => {
      if (
        session.status === "ready" &&
        previousSessionStatus.current !== "ready"
      ) {
        input.resetSessionTiming();
      }
      previousSessionStatus.current = session.status;
    });
    return () => {
      unsubscribeMove();
      unsubscribeState();
      unsubscribeSession();
      input.stop();
      input.disconnect();
    };
  }, [controller, input]);

  const selectDevice = async (): Promise<void> => {
    setDialogError(null);
    setMacDialogRequested(false);
    setMacDialogInitialValue("");
    try {
      const result = await input.requestDevice();
      if (result.rememberedMac) {
        try {
          await input.connect(result.rememberedMac, false);
        } catch (error) {
          setMacDialogInitialValue(result.rememberedMac);
          setMacDialogRequested(true);
          setDialogError(
            error instanceof Error
              ? error.message
              : "蓝牙连接失败",
          );
        }
      } else {
        setMacDialogRequested(true);
      }
    } catch (error) {
      setDialogError(
        error instanceof Error ? error.message : "蓝牙连接失败",
      );
      // Cancellation and platform errors are exposed in the snapshot.
    }
  };

  const connect = async (mac: string): Promise<void> => {
    setDialogError(null);
    try {
      await input.connect(mac);
    } catch (error) {
      setDialogError(
        error instanceof Error ? error.message : "蓝牙连接失败",
      );
    }
  };

  const isBusy = [
    "requesting-device",
    "connecting",
    "synchronizing",
  ].includes(snapshot.connectionState);
  const showDialog = [
    "awaiting-mac",
    "connecting",
    "synchronizing",
    "error",
  ].includes(snapshot.connectionState) && macDialogRequested;

  return (
    <section className="bluetooth-panel">
      <div>
        <span className={`connection-dot is-${snapshot.connectionState}`} />
        <div>
          <strong>Moyu WeiLong V10 AI</strong>
          <small>
            {LABELS[snapshot.connectionState]}
            {snapshot.device?.batteryLevel !== undefined
              ? ` · ${snapshot.device.batteryLevel}%`
              : ""}
          </small>
        </div>
      </div>
      {snapshot.connectionState === "connected" ? (
        <button type="button" onClick={() => input.disconnect()}>
          断开
        </button>
      ) : (
        <button
          type="button"
          disabled={isBusy || snapshot.connectionState === "unsupported"}
          onClick={() => void selectDevice()}
        >
          选择设备
        </button>
      )}
      {snapshot.error && <p>{snapshot.error}</p>}
      {showDialog && (
        <MacAddressDialog
          deviceName={snapshot.selectedDeviceName ?? "WCU_MY32"}
          initialMac={macDialogInitialValue}
          busy={["connecting", "synchronizing"].includes(
            snapshot.connectionState,
          )}
          error={dialogError}
          onCancel={() => {
            setMacDialogRequested(false);
            input.disconnect();
          }}
          onConfirm={(mac) => void connect(mac)}
        />
      )}
    </section>
  );
}
