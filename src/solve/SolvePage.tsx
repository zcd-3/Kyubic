import { useCallback, useEffect, useState } from "react";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { KeyboardMoveInput } from "../input/keyboardMoveInput";
import { CubingScrambleGenerator } from "../scramble/cubingScrambleGenerator";
import { ManualScrambleGenerator } from "../scramble/manualScrambleGenerator";
import type { SolveSessionController } from "../session/solveSessionController";
import type { MoveInputEvent } from "../types/moves";
import { DebugMovePanel } from "./DebugMovePanel";
import { KeyboardHelp } from "./KeyboardHelp";
import { MethodSelect } from "./MethodSelect";
import { InputModeSelect } from "./InputModeSelect";
import { BluetoothConnectionPanel } from "./BluetoothConnectionPanel";
import { ResetButton } from "./ResetButton";
import { ScrambleDisplay } from "./ScrambleDisplay";
import { SolveCubeViewer } from "./SolveCubeViewer";
import { StatusMessage } from "./StatusMessage";
import { TimerDisplay } from "./TimerDisplay";

export function SolvePage({
  controller,
}: {
  controller: SolveSessionController;
}): React.JSX.Element {
  const [session, setSession] = useState(controller.getState());
  const [manualScramble, setManualScramble] = useState("R U2 F' L2");
  const [isGenerating, setIsGenerating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const handleRandom = async (): Promise<void> => {
    setIsGenerating(true);
    setFormError(null);
    try {
      const scramble = await new CubingScrambleGenerator().generate();
      controller.beginScramble(scramble);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "无法生成随机打乱",
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleManual = async (
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    setFormError(null);
    try {
      const scramble = await new ManualScrambleGenerator(
        manualScramble,
      ).generate();
      controller.beginScramble(scramble);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "打乱格式无效",
      );
    }
  };

  const handleMove = (event: MoveInputEvent): void => {
    controller.handleInput(event);
  };

  const isReady = session.status === "ready";

  return (
    <main className="solve-page">
      <header className="app-header">
        <a className="brand" href="/" onClick={(event) => event.preventDefault()}>
          <span className="brand-mark">CP</span>
          <span>
            <strong>CUBE PULSE</strong>
            <small>REAL-TIME SOLVE LAB</small>
          </span>
        </a>
        <MethodSelect
          method={session.method}
          onChange={(method) => controller.setMethod(method)}
        />
        <InputModeSelect
          mode={session.inputMode}
          disabled={session.status !== "ready"}
          onChange={(mode) => controller.setInputMode(mode)}
        />
        <ResetButton onReset={() => controller.reset()} />
      </header>

      <section className="solve-workspace">
        <div className="solve-copy-column">
          <StatusMessage status={session.status} />
          <ScrambleDisplay session={session} />
          {isReady && (
            <div className="scramble-actions">
              <button
                className="primary-action"
                type="button"
                disabled={isGenerating}
                onClick={() => void handleRandom()}
              >
                {isGenerating ? "生成中…" : "生成随机打乱"}
                <span>↗</span>
              </button>
              <form onSubmit={(event) => void handleManual(event)}>
                <label htmlFor="manual-scramble">或输入测试打乱</label>
                <div>
                  <input
                    id="manual-scramble"
                    value={manualScramble}
                    onChange={(event) =>
                      setManualScramble(event.target.value)
                    }
                  />
                  <button type="submit" aria-label="使用此打乱">
                    →
                  </button>
                </div>
              </form>
              {formError && <p className="form-error">{formError}</p>}
            </div>
          )}
          {session.errorMessage && session.status !== "correcting" && (
            <p className="session-error">{session.errorMessage}</p>
          )}
          {session.inputMode === "keyboard" ? (
            <KeyboardHelp />
          ) : (
            <BluetoothConnectionPanel controller={controller} />
          )}
        </div>

        <div className="cube-stage">
          <div className="stage-index">3 × 3 × 3</div>
          <SolveCubeViewer onAdapter={handleAdapter} />
        </div>

        <aside className="solve-data-column">
          <TimerDisplay session={session} />
          <dl className="live-stats">
            <div>
              <dt>打乱进度</dt>
              <dd>
                {session.scrambleIndex} / {session.scrambleTokens.length || 0}
              </dd>
            </div>
            <div>
              <dt>观察时间</dt>
              <dd>{(session.inspectionMs / 1000).toFixed(2)}s</dd>
            </div>
            <div>
              <dt>已记录动作</dt>
              <dd>{session.solveMoves.length}</dd>
            </div>
          </dl>
          <div className="session-note">
            <span>LOCAL SESSION</span>
            <p>输入、计时与记录只存在于当前页面内存。</p>
          </div>
        </aside>
      </section>

      {session.inputMode === "keyboard" && (
        <DebugMovePanel onMove={handleMove} />
      )}
    </main>
  );
}
