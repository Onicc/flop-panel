import pino, { type Logger } from "pino";
import type { AppConfig } from "./config";

export function createLogger(config: AppConfig): Logger {
  const wantsPretty = config.nodeEnv !== "production";
  let transport: { target: string; options: Record<string, unknown> } | undefined;
  if (wantsPretty) {
    try {
      require.resolve("pino-pretty");
      transport = {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "SYS:standard", ignore: "pid,hostname" },
      };
    } catch {
      // The runtime image intentionally omits dev dependencies; fall back to JSON.
      transport = undefined;
    }
  }
  return pino({
    level: config.logLevel,
    base: { app: "flop-miner-panel", version: config.appVersion },
    redact: {
      paths: [
        "req.headers.cookie",
        "req.headers.authorization",
        "res.headers['set-cookie']",
        "password",
        "*.password",
      ],
      censor: "[redacted]",
    },
    transport,
  });
}

export type AppLogger = Logger;
