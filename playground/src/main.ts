import "./style.css";
import { CUBEAST_CONFIG } from "./config.local";
import {
  getExtendedSolve,
  getLatestExtendedSolve,
  login,
} from "./api/cubeastClient";
import { normalizeExtendedSolve } from "./domain/normalizeSolve";
import { createCubePlayer } from "./player/cubePlayer";
import {
  createReplayController,
  type ReplayController,
} from "./player/replayController";
import {
  bindSourceControls,
  renderAppShell,
  renderFatalError,
  renderLoadingState,
  renderReplayPage,
  setSourceMode,
  setLoadingMessage,
} from "./ui/renderApp";

let controller: ReplayController | null = null;
let unsubscribe: (() => void) | null = null;
let requestVersion = 0;

function teardownReplay(): void {
  unsubscribe?.();
  controller?.destroy();
  unsubscribe = null;
  controller = null;
}

async function displayReplay(
  rawPromise: Promise<unknown>,
  version: number,
  latestMode: boolean,
): Promise<void> {
  try {
    const raw = await rawPromise;
    if (version !== requestVersion) {
      return;
    }

    setLoadingMessage("正在解析复原数据…");
    const replay = normalizeExtendedSolve(raw);
    if (latestMode) {
      setSourceMode("latest", replay.id);
    }

    setLoadingMessage("正在初始化 3D 魔方…");
    const player = await createCubePlayer(replay);
    if (version !== requestVersion) {
      return;
    }

    controller = await createReplayController(player, replay);
    unsubscribe = renderReplayPage(replay, player, controller);
  } catch (error) {
    if (version === requestVersion) {
      renderFatalError(error);
    }
  }
}

function loadLatest(): void {
  requestVersion += 1;
  const version = requestVersion;
  teardownReplay();
  setSourceMode("latest");
  renderLoadingState("正在登录 Cubeast…");
  void displayReplay(
    getLatestExtendedSolve(
      CUBEAST_CONFIG.email,
      CUBEAST_CONFIG.password,
      setLoadingMessage,
    ),
    version,
    true,
  );
}

function loadById(solveId: string): void {
  requestVersion += 1;
  const version = requestVersion;
  teardownReplay();
  setSourceMode("id");
  renderLoadingState("正在登录 Cubeast…");

  const request = (async (): Promise<unknown> => {
    const token = await login(
      CUBEAST_CONFIG.email,
      CUBEAST_CONFIG.password,
    );
    setLoadingMessage("正在获取指定复原…");
    return getExtendedSolve(token, solveId);
  })();

  void displayReplay(request, version, false);
}

function bootstrap(): void {
  renderAppShell();
  bindSourceControls({
    onLatest: loadLatest,
    onIdMode: () => {
      requestVersion += 1;
    },
    onId: loadById,
  });
  loadLatest();
}

window.addEventListener("beforeunload", () => {
  teardownReplay();
});

bootstrap();
