import type { Logger } from "pino";

export type UpstreamErrorKind =
  | "network"
  | "timeout"
  | "http"
  | "challenge"
  | "api"
  | "not_found"
  | "schema"
  | "empty";

export class UpstreamError extends Error {
  readonly kind: UpstreamErrorKind;
  readonly status: number | null;
  readonly endpoint: string;
  readonly body: string | null;
  readonly retryAfterMs: number | null;

  constructor(
    kind: UpstreamErrorKind,
    message: string,
    options: {
      status?: number | null;
      endpoint?: string;
      body?: string | null;
      retryAfterMs?: number | null;
    } = {},
  ) {
    super(message);
    this.name = "UpstreamError";
    this.kind = kind;
    this.status = options.status ?? null;
    this.endpoint = options.endpoint ?? "";
    this.body = options.body ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

export interface UpstreamRequestInfo {
  ts: number;
  endpoint: string;
  ok: boolean;
  status: number | null;
  error: string | null;
  cacheStatus: string | null;
  sourceAgeSeconds: number | null;
  latencyMs: number;
}

export interface UpstreamResponse<T> {
  data: T;
  status: number;
  latencyMs: number;
  cacheStatus: string | null;
  sourceAgeSeconds: number | null;
  fetchedAt: number;
}

export interface UpstreamClientOptions {
  baseUrl: string;
  userAgent: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  logger?: Logger;
  onRequest?: (info: UpstreamRequestInfo) => void;
}

function parseNumberHeader(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function retryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return null;
}

export class UpstreamClient {
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: Logger;
  private readonly onRequest?: (info: UpstreamRequestInfo) => void;

  constructor(options: UpstreamClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.userAgent = options.userAgent;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logger = options.logger;
    this.onRequest = options.onRequest;
  }

  private async request<T>(path: string): Promise<UpstreamResponse<T>> {
    const endpoint = path.split("?")[0];
    const started = Date.now();
    let status: number | null = null;
    let cacheStatus: string | null = null;
    let sourceAgeSeconds: number | null = null;
    let errorText: string | null = null;
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": this.userAgent,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = response.status;
      const latencyMs = Date.now() - started;
      cacheStatus = response.headers.get("x-flop-cache-status");
      sourceAgeSeconds = parseNumberHeader(response.headers.get("x-flop-source-age-seconds"));
      const contentType = response.headers.get("content-type") ?? "";
      const text = await response.text();

      if (contentType.includes("text/html")) {
        throw new UpstreamError("challenge", "上游返回 HTML 页面（可能被防护拦截）", {
          status,
          endpoint,
          body: text.slice(0, 300),
        });
      }
      if (!response.ok) {
        const kind = response.status === 404 ? "not_found" : "http";
        throw new UpstreamError(kind, `上游 HTTP ${response.status}`, {
          status,
          endpoint,
          body: text.slice(0, 500),
          retryAfterMs: retryAfterMs(response.headers.get("retry-after")),
        });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new UpstreamError("schema", "上游返回了无法解析的 JSON", {
          status,
          endpoint,
          body: text.slice(0, 300),
        });
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (typeof record.error === "string" && record.error.trim()) {
          const message = record.error.trim();
          const kind: UpstreamErrorKind = /not found/i.test(message) ? "not_found" : "api";
          throw new UpstreamError(kind, message, { status, endpoint });
        }
      }
      this.emit({
        ts: Date.now(),
        endpoint,
        ok: true,
        status,
        error: null,
        cacheStatus,
        sourceAgeSeconds,
        latencyMs,
      });
      return {
        data: parsed as T,
        status,
        latencyMs,
        cacheStatus,
        sourceAgeSeconds,
        fetchedAt: Date.now(),
      };
    } catch (error) {
      const latencyMs = Date.now() - started;
      if (error instanceof UpstreamError) {
        errorText = error.message;
        this.emit({
          ts: Date.now(),
          endpoint,
          ok: false,
          status: error.status ?? status,
          error: error.message,
          cacheStatus,
          sourceAgeSeconds,
          latencyMs,
        });
        throw error;
      }
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError" || /timeout/i.test(error.message));
      const message = error instanceof Error ? error.message : String(error);
      errorText = isTimeout ? "上游请求超时" : `上游网络错误：${message}`;
      const wrapped = new UpstreamError(isTimeout ? "timeout" : "network", errorText, {
        status,
        endpoint,
      });
      this.emit({
        ts: Date.now(),
        endpoint,
        ok: false,
        status,
        error: errorText,
        cacheStatus,
        sourceAgeSeconds,
        latencyMs,
      });
      throw wrapped;
    } finally {
      if (errorText && this.logger) {
        this.logger.debug({ endpoint, error: errorText }, "upstream request failed");
      }
    }
  }

  private emit(info: UpstreamRequestInfo): void {
    if (!this.onRequest) return;
    try {
      this.onRequest(info);
    } catch (error) {
      this.logger?.warn({ error }, "failed to record upstream request");
    }
  }

  getMiner(address: string): Promise<UpstreamResponse<unknown>> {
    return this.request(`/api/miners/${encodeURIComponent(address)}`);
  }

  getMinerListRow(address: string): Promise<UpstreamResponse<unknown>> {
    return this.request(`/api/miners?q=${encodeURIComponent(address)}&limit=5`);
  }

  getAccount(address: string): Promise<UpstreamResponse<unknown>> {
    return this.request(`/api/accounts/${encodeURIComponent(address)}`);
  }

  getStats(): Promise<UpstreamResponse<unknown>> {
    return this.request(`/api/stats`);
  }

  getMiningCapacity(): Promise<UpstreamResponse<unknown>> {
    return this.request(`/api/mining-capacity?window=7d`);
  }

  getOperatorReleases(): Promise<UpstreamResponse<unknown>> {
    return this.request(`/api/operator-releases`);
  }
}

export function isRetryableError(error: unknown): boolean {
  if (!(error instanceof UpstreamError)) return false;
  if (error.kind === "network" || error.kind === "timeout" || error.kind === "api") return true;
  if (error.kind === "http" && error.status !== null) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return false;
}

export function errorMessage(error: unknown): string {
  if (error instanceof UpstreamError) return `${error.kind}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return String(error);
}
