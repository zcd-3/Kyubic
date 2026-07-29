import { useEffect, useState } from "react";
import { createCubeStateTracker } from "../cube/cubeStateTracker";
import { NoopSolveRepository } from "../records/NoopSolveRepository";
import { ReplayPage } from "../replay/ReplayPage";
import {
  createSolveSessionController,
  type SolveSessionController,
} from "../session/solveSessionController";
import { SolvePage } from "../solve/SolvePage";
import type { SolveRecord } from "../types/records";
import type { AppView } from "./appView";

export function App(): React.JSX.Element {
  const [view, setView] = useState<AppView>("solve");
  const [currentRecord, setCurrentRecord] =
    useState<SolveRecord | null>(null);
  const [controller, setController] =
    useState<SolveSessionController | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdController: SolveSessionController | null = null;

    void createCubeStateTracker()
      .then((tracker) => {
        if (!active) {
          return;
        }
        createdController = createSolveSessionController(
          tracker,
          new NoopSolveRepository(),
          (record) => {
            setCurrentRecord(record);
            setView("replay");
          },
        );
        setController(createdController);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "无法初始化魔方引擎",
          );
        }
      });

    return () => {
      active = false;
      createdController?.destroy();
    };
  }, []);

  if (loadError) {
    return (
      <main className="boot-state is-error">
        <span>ENGINE ERROR</span>
        <h1>魔方引擎启动失败</h1>
        <p>{loadError}</p>
      </main>
    );
  }

  if (!controller) {
    return (
      <main className="boot-state">
        <div className="boot-cube" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <span>INITIALIZING CUBE ENGINE</span>
      </main>
    );
  }

  return (
    <>
      <div hidden={view === "replay"}>
        <SolvePage controller={controller} />
      </div>
      {view === "replay" && currentRecord ? (
        <ReplayPage
          record={currentRecord}
          onBack={() => {
            controller.reset();
            setView("solve");
          }}
        />
      ) : null}
    </>
  );
}
