import { shortAddress } from "../shared/format";
import { buildApp } from "./app";
import { Collector } from "./collector/collector";
import { loadConfig } from "./config";
import { closeDatabase, openDatabase } from "./db";
import { Repository } from "./db/repository";
import { decodeSs58 } from "./lib/ss58";
import { createLogger } from "./logger";
import { UpstreamClient } from "./upstream/client";

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`启动失败：${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  const logger = createLogger(config);
  const db = openDatabase(config.dbPath);
  const repo = new Repository(db);

  if (repo.countMiners(true) === 0 && config.seedMiners.length > 0) {
    for (const seed of config.seedMiners) {
      const checked = decodeSs58(seed.address);
      if (!checked.valid) {
        logger.warn({ address: shortAddress(seed.address), error: checked.error }, "invalid seed miner");
        continue;
      }
      const label =
        seed.label.trim().slice(0, 40) || `矿机 ${shortAddress(seed.address, 6, 4)}`;
      repo.insertMiner(seed.address, label);
      logger.info({ address: shortAddress(seed.address), label }, "seeded miner");
    }
  }

  const client = new UpstreamClient({
    baseUrl: config.upstreamBaseUrl,
    userAgent: config.upstreamUserAgent,
    timeoutMs: config.requestTimeoutMs,
    logger,
    onRequest: (info) => {
      repo.insertUpstreamEvent({
        ts: info.ts,
        endpoint: info.endpoint,
        ok: info.ok,
        status: info.status,
        error: info.error,
        cacheStatus: info.cacheStatus,
        sourceAgeSeconds: info.sourceAgeSeconds,
        latencyMs: info.latencyMs,
      });
    },
  });

  const collector = new Collector({ config, repo, client, logger });
  const app = await buildApp({ config, repo, collector, logger });

  await app.listen({ host: config.host, port: config.port });
  logger.info(
    {
      port: config.port,
      nodeEnv: config.nodeEnv,
      dbPath: config.dbPath,
      upstream: config.upstreamBaseUrl,
      cookieSecure: config.cookieSecure,
      miners: repo.countMiners(false),
    },
    "flop miner panel listening",
  );

  collector.start();

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "shutting down");
    try {
      await collector.stop();
      await app.close();
    } finally {
      closeDatabase(db);
      process.exit(0);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ reason }, "unhandled rejection");
  });
}

void main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
