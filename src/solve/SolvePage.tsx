import { useCallback, useEffect, useState } from "react";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { KeyboardMoveInput } from "../input/keyboardMoveInput";
import {
  canConfigureSession,
  canReplaceScramble,
} from "../session/SolveSession";
import type { SolveSessionController } from "../session/solveSessionController";
import { BluetoothConnectionPanel } from "./BluetoothConnectionPanel";
import { InputModeSelect } from "./InputModeSelect";
import { ManualScrambleDialog } from "./ManualScrambleDialog";
import { MethodSelect } from "./MethodSelect";
import { ResetButton } from "./ResetButton";
import { ScrambleDisplay } from "./ScrambleDisplay";
import { SolveCubeViewer } from "./SolveCubeViewer";
import { StatusMessage } from "./StatusMessage";
import { TimerDisplay } from "./TimerDisplay";

export function SolvePage({
  controller,
  replayOpen = false,
  suppressScramble = false,
}: {
  controller: SolveSessionController;
  replayOpen?: boolean;
  suppressScramble?: boolean;
}): React.JSX.Element {
  const [session, setSession] = useState(controller.getState());
  const [manualDialogOpen, setManualDialogOpen] = useState(false);

  useEffect(() => controller.subscribe(setSession), [controller]);

  useEffect(() => {
    if (session.inputMode !== "keyboard") {
      return;
    }
    const input = new KeyboardMoveInput();
    const unsubscribe = input.subscribe((event) =>
      controller.handleInput(event),
    );
    input.start();
    return () => {
      unsubscribe();
      input.stop();
    };
  }, [controller, session.inputMode]);

  const handleAdapter = useCallback(
    (adapter: CubingPlayerAdapter | null) => {
      controller.setPlayerAdapter(adapter);
    },
    [controller],
  );

  const canConfigure = canConfigureSession(session);
  const canReplace = canReplaceScramble(session);

  return (
    <main className="solve-page">
      <header className="app-header">
        <MethodSelect
          method={session.method}
          disabled={!canConfigure}
          onChange={(method) => controller.setMethod(method)}
        />
        <InputModeSelect
          mode={session.inputMode}
          disabled={!canConfigure}
          onChange={(mode) => controller.setInputMode(mode)}
        />
        {session.inputMode === "bluetooth" ? (
          <BluetoothConnectionPanel controller={controller} />
        ) : null}
        <button
          className="toolbar-button"
          type="button"
          disabled={!canReplace}
          onClick={() => setManualDialogOpen(true)}
        >
          Manual 打乱
        </button>
        <button
          className="toolbar-button"
          type="button"
          disabled
          aria-disabled="true"
        >
          连接 AI
        </button>
        <ResetButton onReset={() => controller.reset()} />
      </header>

      <section className="solve-workspace">
        {suppressScramble ? null : (
          <div
            className={
              replayOpen ? "next-scramble-strip" : "scramble-slot"
            }
          >
            <ScrambleDisplay session={session} />
          </div>
        )}
        <div className="cube-stage">
          <SolveCubeViewer onAdapter={handleAdapter} />
        </div>
        <TimerDisplay session={session} />
        <StatusMessage status={session.status} />
        {session.errorMessage && session.status !== "correcting" ? (
          <div className="session-error" role="alert">
            <span>{session.errorMessage}</span>
            {session.scrambleLoadState === "error" ? (
              <button
                type="button"
                onClick={() => controller.generateRandomScramble()}
              >
                重试
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {manualDialogOpen ? (
        <ManualScrambleDialog
          onCancel={() => setManualDialogOpen(false)}
          onConfirm={(scramble) => {
            controller.beginScramble(scramble, "manual");
            setManualDialogOpen(false);
          }}
        />
      ) : null}
    </main>
  );
}
