import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";

export interface SeedMiner {
  address: string;
  label: string;
}

export interface AppConfig {
  nodeEnv: string;
  logLevel: string;
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  panelPassword: string | null;
  panelPasswordHash: string | null;
  sessionSecret: string;
  sessionTtlSeconds: number;
  cookieSecure: boolean;
  trustProxy: boolean;
  collectorEnabled: boolean;
  pollIntervalSeconds: number;
  balanceIntervalSeconds: number;
  networkIntervalSeconds: number;
  capacityIntervalSeconds: number;
  releasesIntervalSeconds: number;
  maxRequestsPerMinute: number;
  maxRequestsPerHour: number;
  requestTimeoutMs: number;
  upstreamBaseUrl: string;
  upstreamUserAgent: string;
  maxMiners: number;
  seedMiners: SeedMiner[];
  appVersion: string;
}

export const APP_VERSION = "1.0.0";
export const DEFAULT_USER_AGENT =
  "FlopMinerPanel/1.0 (+https://github.com/; low-frequency public API reader)";

function envString(env: NodeJS.ProcessEnv, key: string): string | null {
  const value = env[key];
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function envNumber(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = envString(env, key);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function envBoolean(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const raw = envString(env, key);
  if (raw === null) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

function parseSeedMiners(raw: string | null): SeedMiner[] {
  if (!raw) return [];
  const entries = raw
    .split(/[;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const result: SeedMiner[] = [];
  for (const entry of entries) {
    const separator = entry.indexOf("|");
    if (separator === -1) {
      result.push({ address: entry, label: "" });
      continue;
    }
    const address = entry.slice(0, separator).trim();
    const label = entry.slice(separator + 1).trim();
    if (address) result.push({ address, label });
  }
  return result;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = envString(env, "NODE_ENV") ?? "development";
  const isProduction = nodeEnv === "production";
  const dataDir = path.resolve(envString(env, "DATA_DIR") ?? path.join(process.cwd(), "data"));
  const dbPath = path.resolve(envString(env, "DB_PATH") ?? path.join(dataDir, "panel.db"));
  const panelPassword = envString(env, "PANEL_PASSWORD");
  const panelPasswordHash = envString(env, "PANEL_PASSWORD_HASH");

  if (!panelPassword && !panelPasswordHash) {
    throw new Error(
      "No panel password configured. Set PANEL_PASSWORD_HASH (recommended) or PANEL_PASSWORD.",
    );
  }

  let sessionSecret = envString(env, "SESSION_SECRET");
  if (!sessionSecret) {
    if (isProduction) {
      throw new Error("SESSION_SECRET is required when NODE_ENV=production.");
    }
    sessionSecret = crypto.randomBytes(32).toString("hex");
  }
  if (sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters long.");
  }

  const pollIntervalSeconds = Math.max(60, Math.min(86_400, envNumber(env, "POLL_INTERVAL_SECONDS", 300)));
  const maxRequestsPerMinute = Math.max(1, Math.min(60, envNumber(env, "MAX_REQUESTS_PER_MINUTE", 6)));
  const maxRequestsPerHour = Math.max(
    maxRequestsPerMinute,
    Math.min(3600, envNumber(env, "MAX_REQUESTS_PER_HOUR", 300)),
  );

  return {
    nodeEnv,
    logLevel: envString(env, "LOG_LEVEL") ?? (isProduction ? "info" : "debug"),
    host: envString(env, "HOST") ?? "0.0.0.0",
    port: envNumber(env, "PORT", 8080),
    dataDir,
    dbPath,
    panelPassword,
    panelPasswordHash,
    sessionSecret,
    sessionTtlSeconds: Math.max(3600, envNumber(env, "SESSION_TTL_SECONDS", 7 * 24 * 3600)),
    cookieSecure: envBoolean(env, "COOKIE_SECURE", false),
    trustProxy: envBoolean(env, "TRUST_PROXY", false),
    collectorEnabled: envBoolean(env, "COLLECTOR_ENABLED", true),
    pollIntervalSeconds,
    balanceIntervalSeconds: Math.max(60, envNumber(env, "BALANCE_INTERVAL_SECONDS", 900)),
    networkIntervalSeconds: Math.max(60, envNumber(env, "NETWORK_INTERVAL_SECONDS", 300)),
    capacityIntervalSeconds: Math.max(300, envNumber(env, "CAPACITY_INTERVAL_SECONDS", 3600)),
    releasesIntervalSeconds: Math.max(300, envNumber(env, "RELEASES_INTERVAL_SECONDS", 6 * 3600)),
    maxRequestsPerMinute,
    maxRequestsPerHour,
    requestTimeoutMs: Math.max(3000, envNumber(env, "REQUEST_TIMEOUT_MS", 15_000)),
    upstreamBaseUrl: (envString(env, "UPSTREAM_BASE_URL") ?? "https://testnet.flopscan.io").replace(
      /\/+$/,
      "",
    ),
    upstreamUserAgent: envString(env, "UPSTREAM_USER_AGENT") ?? DEFAULT_USER_AGENT,
    maxMiners: Math.max(1, Math.min(500, envNumber(env, "MAX_MINERS", 100))),
    seedMiners: parseSeedMiners(envString(env, "SEED_MINERS")),
    appVersion: APP_VERSION,
  };
}
