import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import pino from "pino";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/server/app";
import type { AppConfig } from "../src/server/config";
import { openDatabase } from "../src/server/db";
import { Repository } from "../src/server/db/repository";
import { SlidingWindowLimiter } from "../src/server/collector/limiter";
import type { CollectorLike } from "../src/server/routes/types";
import type { CollectorStatus } from "../src/shared/types";

export function fixture<T>(name: string): T {
  const file = path.resolve(process.cwd(), "tests/fixtures", name);
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    logLevel: "silent",
    host: "127.0.0.1",
    port: 0,
    dataDir: "/tmp/flop-panel-test",
    dbPath: ":memory:",
    panelPassword: "test-password",
    panelPasswordHash: null,
    sessionSecret: "test-session-secret-0123456789abcdef0123456789abcdef",
    sessionTtlSeconds: 3600,
    cookieSecure: false,
    trustProxy: false,
    collectorEnabled: false,
    pollIntervalSeconds: 300,
    balanceIntervalSeconds: 900,
    networkIntervalSeconds: 300,
    capacityIntervalSeconds: 3600,
    releasesIntervalSeconds: 21_600,
    maxRequestsPerMinute: 100,
    maxRequestsPerHour: 10_000,
    requestTimeoutMs: 5000,
    upstreamBaseUrl: "https://testnet.flopscan.io",
    upstreamUserAgent: "FlopMinerPanel-Test/1.0",
    maxMiners: 100,
    seedMiners: [],
    appVersion: "1.0.2",
    ...overrides,
  };
}

export function testStatus(overrides: Partial<CollectorStatus> = {}): CollectorStatus {
  return {
    running: true,
    lastCycleAt: Date.now(),
    lastMinerSuccessAt: Date.now(),
    lastNetworkSuccessAt: Date.now(),
    lastError: null,
    circuitOpenUntil: null,
    pollIntervalSeconds: 300,
    queueLength: 0,
    nextRunAt: null,
    upstreamBaseUrl: "https://testnet.flopscan.io",
    requestsLastHour: 0,
    recentRequests: [],
    ...overrides,
  };
}

export function stubCollector(): CollectorLike & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    getStatus: () => testStatus(),
    refreshAll: async () => {
      calls.push("all");
    },
    refreshOne: async (address: string) => {
      calls.push(address);
    },
  };
}

export interface TestRepo {
  db: DatabaseSync;
  repo: Repository;
}

export function createTestRepo(): TestRepo {
  const db = openDatabase(":memory:");
  return { db, repo: new Repository(db) };
}

export async function buildTestApp(options: {
  repo: Repository;
  config?: AppConfig;
  collector?: CollectorLike;
}): Promise<{
  app: FastifyInstance;
  repo: Repository;
  config: AppConfig;
  collector: CollectorLike;
}> {
  const config = options.config ?? testConfig();
  const collector = options.collector ?? stubCollector();
  const app = await buildApp({
    config,
    repo: options.repo,
    collector,
    logger: pino({ level: "silent" }),
  });
  await app.ready();
  return { app, repo: options.repo, config, collector };
}

export interface LoginResult {
  sessionCookie: string;
  csrfCookie: string;
  csrf: string;
  headers: Record<string, string>;
}

export async function login(
  app: FastifyInstance,
  password = "test-password",
): Promise<LoginResult> {
  const sessionResponse = await app.inject({ method: "GET", url: "/api/auth/session" });
  const sessionBody = sessionResponse.json() as { csrfToken: string };
  const csrf = sessionBody.csrfToken;
  const loginResponse = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": csrf,
      cookie: `csrf=${csrf}`,
    },
    payload: { password },
  });
  const setCookie = loginResponse.headers["set-cookie"];
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const sessionCookie = cookies.find((item) => item.startsWith("panel_session="))?.split(";")[0] ?? "";
  const csrfCookie =
    cookies.find((item) => item.startsWith("csrf="))?.split(";")[0] ?? `csrf=${csrf}`;
  const csrfValue = csrfCookie.split("=")[1] ?? csrf;
  return {
    sessionCookie,
    csrfCookie,
    csrf: csrfValue,
    headers: {
      cookie: `${sessionCookie}; ${csrfCookie}`,
      "x-csrf-token": csrfValue,
    },
  };
}

export function jsonResponse(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function mockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: unknown, init?: RequestInit) =>
    handler(String(input), init)) as unknown as typeof fetch;
}

export function fastLimiter(): SlidingWindowLimiter {
  return new SlidingWindowLimiter(10_000, 100_000, 0);
}
