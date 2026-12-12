import type { FastifyInstance, FastifyReply } from "fastify";
import type { ApiErrorBody } from "../../shared/types";
import { safeEqual } from "../auth/password";
import { CSRF_COOKIE, SESSION_COOKIE, verifySessionToken } from "../auth/session";
import type { AppConfig } from "../config";
import type { Repository } from "../db/repository";

export function sendApiError(
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): FastifyReply {
  const body: ApiErrorBody = { error: { code, message, ...(details === undefined ? {} : { details }) } };
  return reply.code(status).send(body);
}

export function registerAuthGuard(app: FastifyInstance, config: AppConfig, repo: Repository): void {
  app.addHook("onRequest", async (req, reply) => {
    const path = (req.raw.url ?? "").split("?")[0] ?? "";
    if (!path.startsWith("/api/")) return;
    if (path === "/api/auth/session") return;

    const isLogin = path === "/api/auth/login";
    if (!isLogin) {
      const epoch = Number(repo.getMeta("session.epoch") ?? "0");
      if (!verifySessionToken(req.cookies[SESSION_COOKIE], config, epoch)) {
        return sendApiError(reply, 401, "unauthorized", "请先登录");
      }
    }

    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const cookie = req.cookies[CSRF_COOKIE];
      const header = req.headers["x-csrf-token"];
      const token = Array.isArray(header) ? header[0] : header;
      if (!safeEqual(cookie, token)) {
        return sendApiError(reply, 403, "csrf_failed", "CSRF 校验失败，请刷新页面后重试");
      }
    }
  });
}
