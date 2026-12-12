import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Repository } from "../src/server/db/repository";
import { buildTestApp, createTestRepo, login } from "./helpers";

describe("authentication", () => {
  let app: FastifyInstance;
  let db: DatabaseSync;
  let repo: Repository;

  beforeEach(async () => {
    const testRepo = createTestRepo();
    db = testRepo.db;
    repo = testRepo.repo;
    const built = await buildTestApp({ repo });
    app = built.app;
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it("requires a session for protected API routes", async () => {
    const response = await app.inject({ method: "GET", url: "/api/overview" });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("unauthorized");
  });

  it("rejects a wrong password and accepts the configured password", async () => {
    const session = await app.inject({ method: "GET", url: "/api/auth/session" });
    const csrf = session.json().csrfToken as string;

    const wrong = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-csrf-token": csrf, cookie: `csrf=${csrf}` },
      payload: { password: "wrong-password" },
    });
    expect(wrong.statusCode).toBe(401);

    const auth = await login(app);
    expect(auth.sessionCookie).toContain("panel_session=");
    const protectedResponse = await app.inject({
      method: "GET",
      url: "/api/overview",
      headers: { cookie: auth.sessionCookie },
    });
    expect(protectedResponse.statusCode).toBe(200);
  });

  it("requires CSRF for mutations and clears the session on logout", async () => {
    const auth = await login(app);

    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/refresh",
      headers: { cookie: auth.sessionCookie },
      payload: {},
    });
    expect(noCsrf.statusCode).toBe(403);

    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: auth.headers,
    });
    expect(logout.statusCode).toBe(200);

    const afterLogout = await app.inject({
      method: "GET",
      url: "/api/overview",
      headers: { cookie: auth.sessionCookie },
    });
    expect(afterLogout.statusCode).toBe(401);
  });
});
