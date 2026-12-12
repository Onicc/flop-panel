import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthSession } from "../../shared/types";
import { verifyPanelPassword } from "../auth/password";
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  createSessionToken,
  csrfCookieOptions,
  sessionCookieOptions,
  verifySessionToken,
} from "../auth/session";
import { createCsrfToken } from "../auth/password";
import type { AppConfig } from "../config";
import type { Repository } from "../db/repository";
import type { AppLogger } from "../logger";
import { sendApiError } from "./guard";

const loginSchema = z.object({
  password: z.string().min(1).max(256),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  deps: { config: AppConfig; repo: Repository; logger: AppLogger },
): void {
  const { config, repo, logger } = deps;

  app.get("/api/auth/session", async (req, reply): Promise<AuthSession> => {
    const epoch = Number(repo.getMeta("session.epoch") ?? "0");
    const authenticated = verifySessionToken(req.cookies[SESSION_COOKIE], config, epoch);
    let csrfToken = req.cookies[CSRF_COOKIE];
    if (!csrfToken) {
      csrfToken = createCsrfToken();
      reply.setCookie(CSRF_COOKIE, csrfToken, csrfCookieOptions(config));
    }
    return { authenticated, csrfToken };
  });

  app.post(
    "/api/auth/login",
    {
      config: {
        rateLimit: { max: 8, timeWindow: "15 minutes" },
      },
    },
    async (req, reply) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendApiError(reply, 400, "invalid_body", "请输入密码");
      }
      if (
        !verifyPanelPassword(parsed.data.password, {
          panelPasswordHash: config.panelPasswordHash,
          panelPassword: config.panelPassword,
        })
      ) {
        repo.addAudit("login_failed", null, req.ip);
        logger.warn({ ip: req.ip }, "login failed");
        return sendApiError(reply, 401, "invalid_password", "密码错误");
      }
      const csrfToken = createCsrfToken();
      const epoch = Number(repo.getMeta("session.epoch") ?? "0");
      reply.setCookie(
        SESSION_COOKIE,
        createSessionToken(config, epoch),
        sessionCookieOptions(config),
      );
      reply.setCookie(CSRF_COOKIE, csrfToken, csrfCookieOptions(config));
      repo.addAudit("login_success", null, req.ip);
      logger.info({ ip: req.ip }, "login success");
      return { ok: true, csrfToken };
    },
  );

  app.post("/api/auth/logout", async (req, reply) => {
    const epoch = Number(repo.getMeta("session.epoch") ?? "0");
    repo.setMeta("session.epoch", String(epoch + 1));
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    reply.clearCookie(CSRF_COOKIE, { path: "/" });
    repo.addAudit("logout", null, req.ip);
    return { ok: true };
  });
}
