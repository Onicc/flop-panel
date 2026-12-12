import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Repository } from "../src/server/db/repository";
import { buildTestApp, createTestRepo, login, stubCollector, type LoginResult } from "./helpers";

const A = "5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx";
const B = "5CSpCD6FRBd22Xjre6EMhMocjiWEbRfVwW7YXGmZ7zq8ia6b";

describe("panel API", () => {
  let app: FastifyInstance;
  let db: DatabaseSync;
  let repo: Repository;
  let auth: LoginResult;
  let collector: ReturnType<typeof stubCollector>;

  beforeEach(async () => {
    const testRepo = createTestRepo();
    db = testRepo.db;
    repo = testRepo.repo;
    repo.insertMiner(A, "Miner A");
    const now = Date.now();
    repo.upsertState({
      address: A,
      availability: "online",
      cap_gn: 1000,
      h100e: 0.0025,
      last_good_at: now,
      fail_count: 0,
      error: null,
      stake_flop: 10,
      balance_flop: 20,
      gpu_count: 1,
      gpu_models_json: JSON.stringify([{ name: "NVIDIA H100 80GB HBM3", count: 1, memoryMib: 81559 }]),
      version: "0.1.575",
      min_version: "0.1.172",
      latest_version: "0.1.603",
      upgrade_status: "current",
      last_seen_at: now,
      last_job_at: now - 60_000,
      last_job_kind: "paid",
      is_active: 1,
      blacklisted: 0,
      calibration_phase: "Active",
      lease_state: "active",
      strikes: 0,
      total_rewards_wei: "0",
      total_slashed_wei: "0",
      total_stake_wei: "10000000000000000000",
    });
    repo.insertSnapshot({
      address: A,
      ts: now,
      online: true,
      capGn: 1000,
      stakeFlop: 10,
      balanceFlop: 20,
      gpuCount: 1,
      rewardsFlop: 0,
    });
    collector = stubCollector();
    const built = await buildTestApp({ repo, collector });
    app = built.app;
    auth = await login(app);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it("returns an overview with summary, miners and charts", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/overview?range=24h",
      headers: auth.headers,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.summary.total).toBe(1);
    expect(body.summary.online).toBe(1);
    expect(body.miners[0].label).toBe("Miner A");
    expect(body.charts).toHaveProperty("cap");
    expect(body.charts).toHaveProperty("capByMiner");
    expect(body.charts).toHaveProperty("calibration");
    expect(body.charts).toHaveProperty("networkShare");
    expect(body.status.running).toBe(true);
  });

  it("returns history for aggregate and per-miner queries", async () => {
    const aggregate = await app.inject({
      method: "GET",
      url: "/api/history?range=24h&metric=cap",
      headers: auth.headers,
    });
    expect(aggregate.statusCode).toBe(200);
    expect(aggregate.json().series.length).toBeGreaterThan(0);

    const perMiner = await app.inject({
      method: "GET",
      url: `/api/miners/${A}?range=7d`,
      headers: auth.headers,
    });
    expect(perMiner.statusCode).toBe(200);
    expect(perMiner.json().miner.address).toBe(A);
    expect(perMiner.json().history.cap.metric).toBe("cap");
  });

  it("adds, updates and removes miners while keeping history", async () => {
    const add = await app.inject({
      method: "POST",
      url: "/api/miners",
      headers: auth.headers,
      payload: { address: B, label: "Miner B" },
    });
    expect(add.statusCode).toBe(201);
    expect(collector.calls).toContain(B);

    const duplicate = await app.inject({
      method: "POST",
      url: "/api/miners",
      headers: auth.headers,
      payload: { address: B, label: "Again" },
    });
    expect(duplicate.statusCode).toBe(409);

    const invalid = await app.inject({
      method: "POST",
      url: "/api/miners",
      headers: auth.headers,
      payload: { address: "not-a-valid-address" },
    });
    expect(invalid.statusCode).toBe(400);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/miners/${B}`,
      headers: auth.headers,
      payload: { label: "Renamed" },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().miner.label).toBe("Renamed");

    const remove = await app.inject({
      method: "DELETE",
      url: `/api/miners/${B}`,
      headers: auth.headers,
    });
    expect(remove.statusCode).toBe(200);

    const all = await app.inject({
      method: "GET",
      url: "/api/miners?includeDisabled=1",
      headers: auth.headers,
    });
    const removed = all.json().miners.find((miner: { address: string }) => miner.address === B);
    expect(removed.enabled).toBe(false);
  });

  it("enforces refresh cooldown and CSRF", async () => {
    const wrongCsrf = await app.inject({
      method: "POST",
      url: "/api/refresh",
      headers: { ...auth.headers, "x-csrf-token": "wrong" },
      payload: {},
    });
    expect(wrongCsrf.statusCode).toBe(403);

    const first = await app.inject({
      method: "POST",
      url: "/api/refresh",
      headers: auth.headers,
      payload: {},
    });
    expect(first.statusCode).toBe(202);
    expect(collector.calls).toContain("all");

    const second = await app.inject({
      method: "POST",
      url: "/api/refresh",
      headers: auth.headers,
      payload: {},
    });
    expect(second.statusCode).toBe(429);
  });

  it("returns collector status and health", async () => {
    const status = await app.inject({
      method: "GET",
      url: "/api/status",
      headers: auth.headers,
    });
    expect(status.statusCode).toBe(200);
    expect(status.json().counts.miners).toBe(1);
    expect(status.json().status.upstreamBaseUrl).toBe("https://testnet.flopscan.io");

    const health = await app.inject({ method: "GET", url: "/healthz" });
    expect(health.statusCode).toBe(200);
    expect(health.json().ok).toBe(true);
    const csp = String(health.headers["content-security-policy"] ?? "");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});
