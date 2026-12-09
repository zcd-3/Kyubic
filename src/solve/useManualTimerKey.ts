import { useEffect, useState } from "react";
import type { SolveSessionController } from "../session/solveSessionController";
import type { SolveSession } from "../types/session";

const HOLD_MS = 300;

export type ManualTimerKeyState = "holding" | "armed" | null;

function getKey(event: KeyboardEvent): string {
  if (event.key === " ") return "Space";
  return event.key.length === 1 ? event.key.toUpperCase() : event.key;
}

function canUseTimerKey(event: KeyboardEvent): boolean {
  const target = event.target;
  return !event.defaultPrevented && !event.isComposing && !document.hidden &&
    !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
    !(target instanceof Element &&
      target.closest("input, select, textarea, [contenteditable], dialog, [role='dialog']"));
}

export function useManualTimerKey(
  controller: SolveSessionController,
  key: string | null,
  { status, inspectionStartedAt }: SolveSession,
): ManualTimerKeyState {
  const [keyState, setKeyState] = useState<ManualTimerKeyState>(null);

  useEffect(() => {
    setKeyState(null);
    if (!key || (status !== "inspection" && status !== "solving")) return;

    let press: { code: string; at: number; timeout: number } | null = null;
    const cancelPress = (): void => {
      if (!press) return;
      window.clearTimeout(press.timeout);
      press = null;
      setKeyState(null);
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (getKey(event) !== key || !canUseTimerKey(event)) return;
      event.preventDefault();
      if (event.repeat || press) return;

      const at = performance.now();
      if (status === "solving") {
        controller.stopManualTimer(at);
        return;
      }

      setKeyState("holding");
      press = {
        code: event.code,
        at,
        timeout: window.setTimeout(() => setKeyState("armed"), HOLD_MS),
      };
    };
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (!press || (press.code ? press.code !== event.code : getKey(event) !== key)) {
        return;
      }
      const at = performance.now();
      const canUseKey = canUseTimerKey(event);
      const canStart = canUseKey && at - press.at >= HOLD_MS;
      if (canUseKey) event.preventDefault();
      cancelPress();
      if (canStart) controller.startManualTimer(at);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", cancelPress);
    return () => {
      if (press) window.clearTimeout(press.timeout);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", cancelPress);
    };
  }, [controller, key, status, inspectionStartedAt]);

  return status === "inspection" ? keyState : null;
}
