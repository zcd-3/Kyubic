import { afterEach, describe, expect, it, vi } from "vitest";
import { CubeSolverClient } from "./cubeSolverClient";
import { BldScrambleClient } from "../bld/bldScrambleClient";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";

class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];
  static constructionFails = false;
  static sendFails = false;
  terminate = vi.fn();
  request: { jobId: number } | null = null;
  constructor() {
    super();
    if (FakeWorker.constructionFails) throw new Error("constructor failed");
    FakeWorker.instances.push(this);
  }
  postMessage(request: { jobId: number }) {
    if (FakeWorker.sendFails) throw new Error("send failed");
    this.request = request;
  }
  succeed() {
    this.dispatchEvent(new MessageEvent("message", { data: {
      jobId: this.request?.jobId, ok: true, candidates: [], result: { scramble: "R" },
    } }));
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
  FakeWorker.constructionFails = false;
  FakeWorker.sendFails = false;
});

describe.each(["solver", "scramble"])("%s Worker recovery", (kind) => {
  const setup = () => {
    vi.stubGlobal("Worker", FakeWorker);
    const client = kind === "solver" ? new CubeSolverClient() : new BldScrambleClient();
    const send = () => client instanceof CubeSolverClient
      ? client.analyze("R", "cross", ["white"])
      : client.generate("none", DEFAULT_BLD_SETTINGS);
    return { client, send };
  };
  it.each(["error", "messageerror"])("replaces a failed Worker after %s and ignores late events", async (eventType) => {
    const { client, send } = setup();
    const first = send();
    const second = send();
    const failed = FakeWorker.instances[0];
    failed.dispatchEvent(new Event(eventType));
    await expect(first).rejects.toThrow("Worker");
    await expect(second).rejects.toThrow("Worker");
    expect(failed.terminate).toHaveBeenCalledOnce();
    const retry = send();
    expect(FakeWorker.instances).toHaveLength(2);
    failed.dispatchEvent(new Event(eventType));
    FakeWorker.instances[1].succeed();
    await expect(retry).resolves.toBeDefined();
    client.destroy();
  });
  it.each(["constructionFails", "sendFails"] as const)("cleans up synchronous %s errors and permits retry", async (flag) => {
    const { client, send } = setup();
    FakeWorker[flag] = true;
    await expect(send()).rejects.toThrow("failed");
    FakeWorker[flag] = false;
    const retry = send();
    FakeWorker.instances.at(-1)!.succeed();
    await expect(retry).resolves.toBeDefined();
    client.destroy();
  });
});
