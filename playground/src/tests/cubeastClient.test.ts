import { afterEach, describe, expect, it, vi } from "vitest";
import { getLatestExtendedSolve } from "../api/cubeastClient";

describe("Cubeast client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts the current paginated content response", async () => {
    const responses: unknown[] = [
      { token: "test-token" },
      { content: [{ id: "latest-id" }], meta: { total: 1 } },
      { id: "latest-id", analysis: {} },
    ];
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockImplementation(async () => {
      return new Response(JSON.stringify(responses.shift()), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getLatestExtendedSolve(
      "cube@example.com",
      "secret",
    );

    expect(result).toEqual({ id: "latest-id", analysis: {} });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/cubeast-api/solves?per_page=1&sort=date&sort_direction=desc",
      {
        headers: {
          JWT: "Bearer test-token",
        },
      },
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/cubeast-api/solves/latest-id?view=extended",
      {
        headers: {
          JWT: "Bearer test-token",
        },
      },
    );
  });

  it("retains compatibility with a direct array response", async () => {
    const responses: unknown[] = [
      { token: "test-token" },
      [{ id: "latest-id" }],
      { id: "latest-id" },
    ];
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockImplementation(async () => {
      return new Response(JSON.stringify(responses.shift()), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getLatestExtendedSolve("cube@example.com", "secret"),
    ).resolves.toEqual({ id: "latest-id" });
  });
});
