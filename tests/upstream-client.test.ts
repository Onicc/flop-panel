import { describe, expect, it } from "vitest";
import {
  UpstreamClient,
  UpstreamError,
  isRetryableError,
  type UpstreamRequestInfo,
} from "../src/server/upstream/client";
import { jsonResponse, mockFetch } from "./helpers";

const base = "https://upstream.test";

function clientFor(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
  onRequest?: (info: UpstreamRequestInfo) => void,
) {
  return new UpstreamClient({
    baseUrl: base,
    userAgent: "test",
    timeoutMs: 1000,
    fetchImpl: mockFetch(handler),
    onRequest,
  });
}

describe("upstream client failure modes", () => {
  it("parses a successful response and cache headers", async () => {
    const client = clientFor(() =>
      jsonResponse(
        { latestBlockNumber: 10 },
        200,
        { "x-flop-cache-status": "HIT", "x-flop-source-age-seconds": "12" },
      ),
    );
    const response = await client.getStats();
    expect(response.cacheStatus).toBe("HIT");
    expect(response.sourceAgeSeconds).toBe(12);
    expect((response.data as { latestBlockNumber: number }).latestBlockNumber).toBe(10);
  });

  it("treats HTTP 200 with an error body as an API failure", async () => {
    const client = clientFor(() => jsonResponse({ error: "Era-T reader unavailable" }));
    await expect(client.getMiner("addr")).rejects.toMatchObject({
      kind: "api",
      message: "Era-T reader unavailable",
    });
  });

  it("classifies 404 as not_found", async () => {
    const client = clientFor(() => jsonResponse({ error: "not found" }, 404));
    await expect(client.getMiner("addr")).rejects.toMatchObject({
      kind: "not_found",
      status: 404,
    });
  });

  it("classifies 429 and preserves Retry-After", async () => {
    const client = clientFor(() =>
      jsonResponse({ error: "slow down" }, 429, { "retry-after": "5" }),
    );
    try {
      await client.getMiner("addr");
      throw new Error("expected failure");
    } catch (error) {
      const failure = error as UpstreamError;
      expect(failure.kind).toBe("http");
      expect(failure.status).toBe(429);
      expect(failure.retryAfterMs).toBe(5000);
    }
  });

  it("classifies 503 as a retryable HTTP failure", async () => {
    const client = clientFor(() => jsonResponse({ error: "unavailable" }, 503));
    try {
      await client.getMiner("addr");
      throw new Error("expected failure");
    } catch (error) {
      const failure = error as UpstreamError;
      expect(failure.status).toBe(503);
      expect(isRetryableError(failure)).toBe(true);
    }
  });

  it("detects an HTML challenge", async () => {
    const client = clientFor(
      () =>
        new Response("<html><title>Just a moment...</title></html>", {
          status: 403,
          headers: { "content-type": "text/html" },
        }),
    );
    await expect(client.getMiner("addr")).rejects.toMatchObject({
      kind: "challenge",
      status: 403,
    });
  });

  it("classifies malformed JSON as schema failure", async () => {
    const client = clientFor(
      () =>
        new Response("{not-json", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    await expect(client.getStats()).rejects.toMatchObject({ kind: "schema" });
  });

  it("classifies timeouts and network errors", async () => {
    const timeoutClient = clientFor(() => {
      const error = new Error("The operation was aborted");
      error.name = "TimeoutError";
      throw error;
    });
    await expect(timeoutClient.getStats()).rejects.toMatchObject({ kind: "timeout" });

    const networkClient = clientFor(() => {
      throw new Error("fetch failed");
    });
    await expect(networkClient.getStats()).rejects.toMatchObject({ kind: "network" });
  });

  it("reports retryability by error class", () => {
    expect(isRetryableError({ kind: "not_found" })).toBe(false);
    expect(
      isRetryableError(new UpstreamError("http", "503", { status: 503 })),
    ).toBe(true);
    expect(
      isRetryableError(new UpstreamError("http", "429", { status: 429 })),
    ).toBe(true);
    expect(isRetryableError(new UpstreamError("challenge", "blocked"))).toBe(false);
    expect(isRetryableError(new UpstreamError("api", "Era-T"))).toBe(true);
  });

  it("reports each request to onRequest", async () => {
    const events: Array<{ ok: boolean; endpoint: string }> = [];
    const client = clientFor(
      () => jsonResponse({ data: [] }),
      (info) => events.push({ ok: info.ok, endpoint: info.endpoint }),
    );
    await client.getMinerListRow("addr");
    expect(events).toHaveLength(1);
    expect(events[0]!.ok).toBe(true);
    expect(events[0]!.endpoint).toBe("/api/miners");
  });
});
