import type { TwistyPlayer } from "cubing/twisty";
import type { ReplayData } from "../domain/replayTypes";
import type { ReplayController } from "../player/replayController";
import { renderControls } from "./renderControls";
import { renderMetrics } from "./renderMetrics";
import { renderStepButtons } from "./renderStepButtons";

function getApp(): HTMLElement {
  const app = document.querySelector<HTMLElement>("#app");
  if (!app) {
    throw new Error("页面缺少 #app 根节点");
  }
  return app;
}

function getContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>("#page-content");
  if (!content) {
    throw new Error("页面缺少内容区域");
  }
  return content;
}

export type ReplaySourceMode = "latest" | "id";

export interface SourceControlHandlers {
  onLatest(): void;
  onIdMode(): void;
  onId(solveId: string): void;
}

export function renderAppShell(): void {
  getApp().innerHTML = `
    <main class="app-shell">
      <header class="masthead">
        <div>
          <p class="eyebrow">LATEST SOLVE / REAL-TIME REPLAY</p>
          <h1>复原<span>回放</span></h1>
        </div>
        <div class="status-chip">
          <i aria-hidden="true"></i>
          <span>本地连接</span>
        </div>
      </header>
      <section class="source-switcher" aria-label="记录来源">
        <div class="source-tabs" role="tablist" aria-label="选择记录来源">
          <button
            id="source-latest"
            class="source-tab is-active"
            type="button"
            role="tab"
            aria-selected="true"
          >最新记录</button>
          <button
            id="source-id"
            class="source-tab"
            type="button"
            role="tab"
            aria-selected="false"
          >按 ID 查找</button>
        </div>
        <div id="latest-record-info" class="record-source-detail">
          <span>最新记录 ID</span>
          <code id="latest-record-id">读取中…</code>
        </div>
        <form id="id-search-form" class="id-search-form" hidden>
          <label for="solve-id-input">复原记录 ID</label>
          <div>
            <input
              id="solve-id-input"
              name="solveId"
              type="text"
              autocomplete="off"
              spellcheck="false"
              placeholder="粘贴 Cubeast solve ID"
              required
            />
            <button type="submit" aria-label="加载该记录" title="加载该记录">→</button>
          </div>
        </form>
      </section>
      <div id="page-content"></div>
      <footer>Cubeast data · Local memory only · Timestamp-accurate playback</footer>
    </main>
  `;
  renderLoadingState("正在准备播放器…");
}

export function bindSourceControls(
  handlers: SourceControlHandlers,
): void {
  const latestButton =
    document.querySelector<HTMLButtonElement>("#source-latest");
  const idButton = document.querySelector<HTMLButtonElement>("#source-id");
  const form = document.querySelector<HTMLFormElement>("#id-search-form");
  const input =
    document.querySelector<HTMLInputElement>("#solve-id-input");

  latestButton?.addEventListener("click", () => {
    setSourceMode("latest");
    handlers.onLatest();
  });
  idButton?.addEventListener("click", () => {
    setSourceMode("id");
    handlers.onIdMode();
    requestAnimationFrame(() => input?.focus());
  });
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const solveId = input?.value.trim() ?? "";
    if (solveId) {
      handlers.onId(solveId);
    }
  });
}

export function setSourceMode(
  mode: ReplaySourceMode,
  latestRecordId?: string,
): void {
  const latestButton =
    document.querySelector<HTMLButtonElement>("#source-latest");
  const idButton = document.querySelector<HTMLButtonElement>("#source-id");
  const latestInfo =
    document.querySelector<HTMLElement>("#latest-record-info");
  const idForm = document.querySelector<HTMLFormElement>("#id-search-form");
  const idOutput = document.querySelector<HTMLElement>("#latest-record-id");
  const isLatest = mode === "latest";

  latestButton?.classList.toggle("is-active", isLatest);
  idButton?.classList.toggle("is-active", !isLatest);
  latestButton?.setAttribute("aria-selected", String(isLatest));
  idButton?.setAttribute("aria-selected", String(!isLatest));
  if (latestInfo) {
    latestInfo.hidden = !isLatest;
  }
  if (idForm) {
    idForm.hidden = isLatest;
  }
  if (isLatest && idOutput) {
    idOutput.textContent = latestRecordId || "读取中…";
  }
}

export function renderLoadingState(message: string): void {
  getContent().innerHTML = `
    <section class="loading-card" aria-live="polite">
      <div class="loader-cube" aria-hidden="true">
        <i></i><i></i><i></i><i></i>
      </div>
      <p id="loading-message">${escapeHtml(message)}</p>
    </section>
  `;
}

export function setLoadingMessage(message: string): void {
  const element = document.querySelector("#loading-message");
  if (element) {
    element.textContent = message;
  }
}

export function renderFatalError(error: unknown): void {
  const message =
    error instanceof Error ? error.message : "发生了未知错误，请稍后重试";
  getContent().innerHTML = `
    <section class="error-card" role="alert">
      <span class="error-code">!</span>
      <div>
        <p class="section-kicker">播放器未能启动</p>
        <h2>${escapeHtml(message)}</h2>
        <p>确认记录 ID、本地配置与网络后重试。</p>
      </div>
    </section>
  `;
}

export function renderReplayPage(
  replay: ReplayData,
  player: TwistyPlayer,
  controller: ReplayController,
): () => void {
  getContent().innerHTML = `
    <div id="metrics-root"></div>
    <section class="replay-grid">
      <article class="cube-card">
        <div class="section-heading">
          <div>
            <p class="section-kicker">3D RECONSTRUCTION</p>
            <h2>魔方视图</h2>
          </div>
          <span class="live-badge">REAL TIME</span>
        </div>
        <div id="cube-player"></div>
      </article>
      <aside class="data-column">
        <section class="panel">
          <div class="section-heading compact">
            <div>
              <p class="section-kicker">PHASES</p>
              <h2>复原阶段</h2>
            </div>
          </div>
          <div id="steps-root"></div>
        </section>
        <section class="panel controls-section">
          <div class="section-heading compact">
            <div>
              <p class="section-kicker">PLAYBACK</p>
              <h2>时间控制</h2>
            </div>
          </div>
          <div id="controls-root"></div>
        </section>
      </aside>
    </section>
  `;

  document.querySelector("#metrics-root")?.append(renderMetrics(replay.metrics));
  document.querySelector("#cube-player")?.append(player);
  const stepView = renderStepButtons(replay, controller);
  const controlsView = renderControls(replay, controller);
  document.querySelector("#steps-root")?.append(stepView.element);
  document.querySelector("#controls-root")?.append(controlsView.element);

  return controller.subscribe((state) => {
    stepView.update(state);
    controlsView.update(state);
  });
}

function escapeHtml(value: string): string {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}
