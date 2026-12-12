import crypto from "node:crypto";
import type { AppConfig } from "../config";

const SESSION_VERSION = 1;

interface SessionPayload {
  v: number;
  exp: number;
  n: string;
  epoch: number;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(secret: string, payload: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(config: AppConfig, epoch: number, now = Date.now()): string {
  const payload: SessionPayload = {
    v: SESSION_VERSION,
    exp: now + config.sessionTtlSeconds * 1000,
    n: crypto.randomBytes(12).toString("hex"),
    epoch,
  };
  const encoded = base64url(JSON.stringify(payload));
  return `${encoded}.${sign(config.sessionSecret, encoded)}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  config: AppConfig,
  currentEpoch: number,
  now = Date.now(),
): boolean {
  if (!token) return false;
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return false;
  const encoded = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = sign(config.sessionSecret, encoded);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (payload.v !== SESSION_VERSION) return false;
    if (!Number.isFinite(payload.exp) || payload.exp <= now) return false;
    if (payload.epoch !== currentEpoch) return false;
    return true;
  } catch {
    return false;
  }
}

export const SESSION_COOKIE = "panel_session";
export const CSRF_COOKIE = "csrf";

export function sessionCookieOptions(config: AppConfig): {
  path: string;
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  maxAge: number;
} {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    maxAge: config.sessionTtlSeconds,
  };
}

export function csrfCookieOptions(config: AppConfig): {
  path: string;
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  maxAge: number;
} {
  return {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    secure: config.cookieSecure,
    maxAge: config.sessionTtlSeconds,
  };
}
