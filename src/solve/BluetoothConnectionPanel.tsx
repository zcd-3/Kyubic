import { useEffect, useRef, useState, type RefObject } from "react";
import type { LiveCubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import {
  MoyuAiV10Input,
  type MoyuInputSnapshot,
} from "../input/bluetooth/MoyuAiV10Input";
import {
  loadMoyuDeviceProfiles,
  loadSelectedMoyuDeviceMac,
  saveMoyuDeviceProfile,
  saveSelectedMoyuDeviceMac,
} from "../input/bluetooth/moyuAiV10Identity";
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
  cubeViewerRef,
  gyroFollowEnabled,
}: {
  controller: SolveSessionController;
  cubeViewerRef: RefObject<LiveCubingPlayerAdapter | null>;
  gyroFollowEnabled: boolean;
}): React.JSX.Element {
  const inputRef = useRef<MoyuAiV10Input | null>(null);
  if (!inputRef.current) {
    inputRef.current = new MoyuAiV10Input();
  }
  const input = inputRef.current;
  const [snapshot, setSnapshot] = useState(input.getSnapshot());
  const [profiles, setProfiles] = useState(loadMoyuDeviceProfiles);
  const [selectedMac, setSelectedMac] = useState(loadSelectedMoyuDeviceMac);
  const [pendingProfileName, setPendingProfileName] = useState<string | null>(
    null,
  );
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [macDialogRequested, setMacDialogRequested] = useState(false);
  const [macDialogInitialValue, setMacDialogInitialValue] = useState("");
  const [orientationMode, setOrientationMode] = useState<
    "idle" | "aligning" | "following"
  >("idle");
  const [orientationError, setOrientationError] = useState<string | null>(null);
  const wasConnected = useRef(false);
  const previousSessionStatus = useRef(controller.getState().status);

  useEffect(() => {
    input.start();
    const unsubscribeMove = input.subscribe((event) =>
      controller.handleInput(event),
    );
    const unsubscribeState = input.subscribeState((next) => {
      setSnapshot(next);
      controller.setBluetoothConnection(next.connectionState, next.device);
      if (wasConnected.current && next.connectionState !== "connected") {
        cubeViewerRef.current?.clearOrientationCalibration();
        setOrientationMode("idle");
        setOrientationError(null);
      }
      if (
        wasConnected.current &&
        ["disconnected", "error"].includes(next.connectionState) &&
        (() => {
          const session = controller.getState();
          return session.status !== "ready" || session.scrambleIndex > 0;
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
      cubeViewerRef.current?.clearOrientationCalibration();
      input.stop();
      input.disconnect();
    };
  }, [controller, cubeViewerRef, input]);

  useEffect(() => {
    if (gyroFollowEnabled) {
      const unsubscribe = input.subscribeOrientation((orientation, receivedAt) => {
        controller.handleBluetoothOrientation(orientation, receivedAt);
        cubeViewerRef.current?.updateOrientation(orientation);
      });
      return () => {
        unsubscribe();
        controller.clearBluetoothOrientation();
      };
    }
    cubeViewerRef.current?.clearOrientationCalibration();
    setOrientationMode("idle");
    setOrientationError(null);
  }, [controller, cubeViewerRef, gyroFollowEnabled, input]);

  const calibrateOrientation = (): void => {
    if (orientationMode !== "aligning") {
      cubeViewerRef.current?.clearOrientationCalibration();
      controller.setBluetoothOrientationAlignment(null);
      setOrientationMode("aligning");
      return;
    }

    const orientation = input.getLatestOrientation();
    if (!orientation) {
      setOrientationError(
        "尚未收到陀螺仪数据。轻转整颗魔方后重试，并确认陀螺仪已启用。",
      );
      return;
    }
    const alignment = cubeViewerRef.current?.calibrateOrientation(orientation);
    if (!alignment) {
      setOrientationError("3D 魔方暂时无法校准，请稍后重试。");
      return;
    }
    controller.setBluetoothOrientationAlignment(alignment);
    setOrientationError(null);
    setOrientationMode("following");
  };

  const createDevice = async (): Promise<void> => {
    const enteredName = window.prompt("设备名称");
    if (enteredName === null) {
      return;
    }
    const name = enteredName.trim();
    if (!name) {
      setDialogError("请输入设备名称");
      return;
    }
    if (profiles.some((profile) => profile.name === name)) {
      setDialogError("设备名称不能重复");
      return;
    }
    setDialogError(null);
    setMacDialogRequested(false);
    setPendingProfileName(name);
    try {
      const result = await input.requestDevice();
      setMacDialogInitialValue(result.rememberedMac ?? "");
      setMacDialogRequested(true);
    } catch (error) {
      setPendingProfileName(null);
      setDialogError(
        error instanceof Error ? error.message : "蓝牙连接失败",
      );
    }
  };

  const connectSelected = async (): Promise<void> => {
    const profile = profiles.find((item) => item.mac === selectedMac);
    if (!profile) {
      return;
    }
    setDialogError(null);
    setPendingProfileName(null);
    setMacDialogRequested(false);
    try {
      await input.requestDevice();
      await input.connect(profile.mac, false);
    } catch (error) {
      setDialogError(
        error instanceof Error ? error.message : "蓝牙连接失败",
      );
    }
  };

  const connectNewDevice = async (mac: string): Promise<void> => {
    if (!pendingProfileName) {
      return;
    }
    setDialogError(null);
    try {
      await input.connect(mac);
      const next = saveMoyuDeviceProfile(pendingProfileName, mac);
      setProfiles(next);
      setSelectedMac(saveSelectedMoyuDeviceMac(mac));
      setPendingProfileName(null);
      setMacDialogRequested(false);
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
  const isConnected = snapshot.connectionState === "connected";
  const showDialog = [
    "awaiting-mac",
    "connecting",
    "synchronizing",
    "error",
  ].includes(snapshot.connectionState) && macDialogRequested;

  return (
    <section className="bluetooth-panel">
      <label className="minimal-select bluetooth-device-select">
        <span>设备</span>
        <select
          aria-label="蓝牙设备"
          value={selectedMac}
          disabled={isBusy || isConnected}
          onChange={(event) =>
            setSelectedMac(
              saveSelectedMoyuDeviceMac(event.currentTarget.value),
            )
          }
        >
          <option value="">请选择设备</option>
          {profiles.map((profile) => (
            <option key={profile.mac} value={profile.mac}>
              {profile.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={isBusy || isConnected}
        onClick={() => void createDevice()}
      >
        新建设备
      </button>
      <div className="bluetooth-status" role="status">
        <span className={`connection-dot is-${snapshot.connectionState}`} />
        <small>
          {LABELS[snapshot.connectionState]}
          {snapshot.device?.batteryLevel !== undefined
            ? ` · ${snapshot.device.batteryLevel}%`
            : ""}
          {gyroFollowEnabled && orientationMode === "following" ? " · 朝向跟随中" : ""}
        </small>
      </div>
      {isConnected ? (
        <button type="button" onClick={() => input.disconnect()}>
          断开
        </button>
      ) : (
        <button
          type="button"
          disabled={
            !selectedMac ||
            isBusy ||
            snapshot.connectionState === "unsupported"
          }
          onClick={() => void connectSelected()}
        >
          连接
        </button>
      )}
      {isConnected && gyroFollowEnabled && (
        <>
          <button
            type="button"
            onClick={calibrateOrientation}
            aria-describedby={
              orientationMode === "aligning" ? "bluetooth-orientation-guide" : undefined
            }
          >
            {orientationMode === "aligning"
              ? "确认校准"
              : orientationMode === "following" ? "重新校准" : "校准朝向"}
          </button>
          {orientationMode === "aligning" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setOrientationMode("idle");
                  setOrientationError(null);
                }}
              >
                取消校准
              </button>
              <small id="bluetooth-orientation-guide" role="status">
                {orientationError ?? "将实物的中心色朝向与屏幕对齐，保持不动后确认校准。"}
              </small>
            </>
          )}
        </>
      )}
      {(snapshot.error || (!showDialog && dialogError)) ? (
        <p>{snapshot.error ?? dialogError}</p>
      ) : null}
      {showDialog ? (
        <MacAddressDialog
          deviceName={snapshot.selectedDeviceName ?? "WCU_MY32"}
          initialMac={macDialogInitialValue}
          busy={["connecting", "synchronizing"].includes(
            snapshot.connectionState,
          )}
          error={dialogError}
          onCancel={() => {
            setMacDialogRequested(false);
            setPendingProfileName(null);
            input.disconnect();
          }}
          onConfirm={(mac) => void connectNewDevice(mac)}
        />
      ) : null}
    </section>
  );
}
