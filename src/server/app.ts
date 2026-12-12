import fs from "node:fs";
import path from "node:path";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import compress from "@fastify/compress";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import type { AppConfig } from "./config";
import type { Repository } from "./db/repository";
import type { AppLogger } from "./logger";
import { registerAuthRoutes } from "./routes/auth";
import { registerAuthGuard, sendApiError } from "./routes/guard";
import { registerMinerRoutes } from "./routes/miners";
import { registerOverviewRoutes } from "./routes/overview";
import type { CollectorLike } from "./routes/types";

export interface AppDeps {
  config: AppConfig;
  repo: Repository;
  collector: CollectorLike;
  logger: AppLogger;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: deps.logger,
    trustProxy: deps.config.trustProxy,
    bodyLimit: 128 * 1024,
  }) as unknown as FastifyInstance;

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        // Never force HTTPS on a deliberately plain-HTTP LAN test. In production
        // behind TLS, cookieSecure=true keeps the browser upgrade directive.
        upgradeInsecureRequests: deps.config.cookieSecure ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: deps.config.cookieSecure ? undefined : false,
    originAgentCluster: deps.config.cookieSecure ? undefined : false,
  });
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(rateLimit, { global: false });

  registerAuthGuard(app, deps.config, deps.repo);
  registerAuthRoutes(app, deps);
  registerOverviewRoutes(app, deps);
  registerMinerRoutes(app, deps);

  app.get("/healthz", async () => ({ ok: true, service: "flop-miner-panel", now: Date.now() }));

  const webDist = path.resolve(__dirname, "../web");
  const indexHtml = path.join(webDist, "index.html");
  if (fs.existsSync(indexHtml)) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: "/",
      wildcard: false,
      cacheControl: false,
      setHeaders(res, filePath) {
        const relative = path.relative(webDist, filePath);
        if (relative.startsWith("assets/")) {
          res.header("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.header("Cache-Control", "no-cache");
        }
      },
    });
    app.setNotFoundHandler((req, reply) => {
      const url = req.raw.url ?? "";
      if (url.startsWith("/api/")) {
        return sendApiError(reply, 404, "not_found", "接口不存在");
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        return sendApiError(reply, 405, "method_not_allowed", "方法不允许");
      }
      return reply.sendFile("index.html");
    });
  } else {
    app.get("/", async () => ({
      service: "flop-miner-panel",
      message: "前端尚未构建。开发模式请运行 npm run dev:web，或先执行 npm run build。",
    }));
  }

  app.setErrorHandler((error: FastifyError, req, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      deps.logger.error({ err: error, url: req.url }, "request failed");
    }
    if (status === 429) {
      return reply.code(429).send({
        error: { code: "rate_limited", message: "请求过于频繁，请稍后再试" },
      });
    }
    return reply.code(status).send({
      error: {
        code: status >= 500 ? "internal_error" : "request_failed",
        message: status >= 500 ? "服务器内部错误" : error.message,
      },
    });
  });

  return app;
}
