import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Collector } from "../src/server/collector/collector";
import { SlidingWindowLimiter } from "../src/server/collector/limiter";
import { UpstreamClient } from "../src/server/upstream/client";
import { fixture, jsonResponse, mockFetch, testConfig } from "./helpers";
import type { Repository } from "../src/server/db/repository";
import { createTestRepo } from "./helpers";
import type { DatabaseSync } from "node:sqlite";

const ADDRESS = "5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx";

type Mode =
  | "success"
  | "fail"
  | "partial"
  | "notfound"
  | "throttle"
  | "challenge"
  | "empty"
  | "unavailable";

function detailWithoutCap(): Record<string, unknown> {
  const full = fixture<Record<string, any>>("miner-detail-full.json");
  const clone = JSON.parse(JSON.stringify(full)) as Record<string, any>;
  delete clone.calibration.capGflopsPerSec;
  delete clone.calibration.empiricalCapGflopsPerSec;
  delete clone.calibration.lastFinalizedCap;
  delete clone.calibration.expiresAtBlock;
  clone.calibration.phase = "Unknown";
  clone.calibration.leaseState = "unknown";
  clone.calibrationReport.events = [];
  return clone;
}

describe("collector resilience", () => {
  let db: DatabaseSync;
  let repo: Repository;
  let mode: Mode;
  let collector: Collector;

  beforeEach(() => {
    const testRepo = createTestRepo();
    db = testRepo.db;
    repo = testRepo.repo;
    repo.insertMiner(ADDRESS, "Test miner");
    mode = "success";

    const full = fixture("miner-detail-full.json");
    const partial = detailWithoutCap();
    const account = fixture("account.json");
    const fetchImpl = mockFetch((url) => {
      if (url.includes("/api/accounts/")) return jsonResponse(account);
      if (url.includes("/api/miners?")) return jsonResponse({ data: [] });
      if (url.includes("/api/miners/")) {
        if (mode === "fail") return jsonResponse({ error: "Era-T reader unavailable" });
        if (mode === "notfound") return jsonResponse({ error: "Miner not found" });
        if (mode === "throttle") {
          return jsonResponse({ error: "rate limited" }, 429, { "retry-after": "0" });
        }
        if (mode === "challenge") {
          return new Response("<html><title>Just a moment...</title></html>", {
            status: 403,
            headers: { "content-type": "text/html" },
          });
        }
        if (mode === "empty") return jsonResponse({});
        if (mode === "unavailable") return jsonResponse({ error: "unavailable" }, 503);
        if (mode === "partial") return jsonResponse(partial);
        return jsonResponse(full);
      }
      return jsonResponse({ error: "unexpected" }, 404);
    });

    const client = new UpstreamClient({
      baseUrl: "https://testnet.flopscan.io",
      userAgent: "test",
      timeoutMs: 2000,
      fetchImpl,
    });
    collector = new Collector({
      config: testConfig(),
      repo,
      client,
      logger: pino({ level: "silent" }),
      limiter: new SlidingWindowLimiter(10_000, 100_000, 0),
      retryDelaysMs: [0, 0],
    });
  });

  afterEach(() => {
    db.close();
  });

  it("stores a good snapshot and preserves it across failures", async () => {
    await collector.refreshOne(ADDRESS);
    const good = repo.getState(ADDRESS)!;
    expect(good.cap_gn).toBe(1_084_822);
    expect(good.availability).toBe("online");
    expect(good.fail_count).toBe(0);
    const goodTimestamp = good.last_good_at;

    mode = "fail";
    await collector.refreshOne(ADDRESS);
    const afterOne = repo.getState(ADDRESS)!;
    expect(afterOne.cap_gn).toBe(1_084_822);
    expect(afterOne.availability).toBe("online");
    expect(afterOne.fail_count).toBe(1);
    expect(afterOne.last_good_at).toBe(goodTimestamp);
    expect(afterOne.error).toContain("Era-T");

    await collector.refreshOne(ADDRESS);
    await collector.refreshOne(ADDRESS);
    const afterThree = repo.getState(ADDRESS)!;
    expect(afterThree.cap_gn).toBe(1_084_822);
    expect(afterThree.fail_count).toBe(3);
    expect(afterThree.availability).toBe("unknown");
    expect(collector.getStatus().lastError).toContain("Era-T");
  });

  it("keeps last good values on a transient 404 / Miner Not Found", async () => {
    await collector.refreshOne(ADDRESS);
    const good = repo.getState(ADDRESS)!;
    expect(good.cap_gn).toBe(1_084_822);

    mode = "notfound";
    await collector.refreshOne(ADDRESS);
    const state = repo.getState(ADDRESS)!;
    expect(state.cap_gn).toBe(1_084_822);
    expect(state.availability).toBe("online");
    expect(state.fail_count).toBe(1);
    expect(state.error).toContain("Miner not found");
  });

  it("opens the circuit on 429 and HTML challenge", async () => {
    await collector.refreshOne(ADDRESS);
    mode = "throttle";
    await collector.refreshOne(ADDRESS);
    expect(collector.getStatus().circuitOpenUntil).toBeGreaterThan(Date.now());
    expect(repo.getState(ADDRESS)!.cap_gn).toBe(1_084_822);

    const fresh = createTestRepo();
    const freshRepo = fresh.repo;
    freshRepo.insertMiner(ADDRESS, "Test miner");
    const client = new UpstreamClient({
      baseUrl: "https://testnet.flopscan.io",
      userAgent: "test",
      timeoutMs: 2000,
      fetchImpl: mockFetch((url) => {
        if (url.includes("/api/accounts/")) return jsonResponse(fixture("account.json"));
        if (url.includes("/api/miners?")) return jsonResponse({ data: [] });
        if (url.includes("/api/miners/")) {
          return new Response("<html>blocked</html>", {
            status: 429,
            headers: { "content-type": "text/html" },
          });
        }
        return jsonResponse({});
      }),
    });
    const freshCollector = new Collector({
      config: testConfig(),
      repo: freshRepo,
      client,
      logger: pino({ level: "silent" }),
      limiter: new SlidingWindowLimiter(10_000, 100_000, 0),
      retryDelaysMs: [0, 0],
    });
    await freshCollector.refreshOne(ADDRESS);
    expect(freshCollector.getStatus().circuitOpenUntil).toBeGreaterThan(Date.now());
    fresh.db.close();
  });

  it("keeps last good values on a 503 and does not open the circuit immediately", async () => {
    await collector.refreshOne(ADDRESS);
    mode = "unavailable";
    await collector.refreshOne(ADDRESS);
    const state = repo.getState(ADDRESS)!;
    expect(state.cap_gn).toBe(1_084_822);
    expect(state.fail_count).toBe(1);
    expect(state.error).toContain("503");
    expect(collector.getStatus().circuitOpenUntil).toBeNull();
  });

  it("keeps last good capacity on an empty/schema-invalid response", async () => {
    await collector.refreshOne(ADDRESS);
    mode = "empty";
    await collector.refreshOne(ADDRESS);
    const state = repo.getState(ADDRESS)!;
    expect(state.cap_gn).toBe(1_084_822);
    expect(state.fail_count).toBe(1);
    expect(state.error).toContain("address");
  });

  it("keeps last good capacity when a success response is partial", async () => {
    await collector.refreshOne(ADDRESS);
    expect(repo.getState(ADDRESS)!.cap_gn).toBe(1_084_822);

    mode = "partial";
    await collector.refreshOne(ADDRESS);
    const partial = repo.getState(ADDRESS)!;
    expect(partial.cap_gn).toBe(1_084_822);
    expect(partial.h100e).toBeCloseTo(2.712055, 5);
    expect(partial.availability).toBe("online");
    expect(partial.fail_count).toBe(0);
    expect(partial.error).toContain("部分字段");
  });
});
