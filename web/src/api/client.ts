import type {
  AuthSession,
  HistoryResponse,
  MinerDetailResponse,
  MinerRow,
  OverviewResponse,
  RangeKey,
  StatusResponse,
} from "@shared/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let csrfToken = "";

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

export function getCsrfToken(): string {
  return csrfToken;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = csrfToken;

  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = payload as { error?: { code?: string; message?: string } } | null;
    const code = body?.error?.code ?? `http_${response.status}`;
    const message = body?.error?.message ?? `请求失败（HTTP ${response.status}）`;
    if (response.status === 401 && !path.startsWith("/api/auth/")) {
      window.dispatchEvent(new CustomEvent("flop:unauthorized"));
    }
    throw new ApiError(response.status, code, message);
  }

  return payload as T;
}

export async function getSession(): Promise<AuthSession> {
  const session = await request<AuthSession>("/api/auth/session");
  setCsrfToken(session.csrfToken);
  return session;
}

export async function login(password: string): Promise<{ ok: boolean; csrfToken: string }> {
  const result = await request<{ ok: boolean; csrfToken: string }>("/api/auth/login", {
    method: "POST",
    body: { password },
  });
  setCsrfToken(result.csrfToken);
  return result;
}

export async function logout(): Promise<void> {
  await request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
  setCsrfToken("");
}

export async function getOverview(range: RangeKey): Promise<OverviewResponse> {
  return request<OverviewResponse>(`/api/overview?range=${encodeURIComponent(range)}`);
}

export async function getMiners(includeDisabled = false): Promise<{ miners: MinerRow[] }> {
  return request<{ miners: MinerRow[] }>(
    `/api/miners?includeDisabled=${includeDisabled ? "1" : "0"}`,
  );
}

export async function addMiner(address: string, label: string): Promise<{ miner: MinerRow }> {
  return request<{ miner: MinerRow }>("/api/miners", {
    method: "POST",
    body: { address, label: label || undefined },
  });
}

export async function updateMiner(
  address: string,
  fields: { label?: string; enabled?: boolean; sortOrder?: number },
): Promise<{ miner: MinerRow }> {
  return request<{ miner: MinerRow }>(`/api/miners/${encodeURIComponent(address)}`, {
    method: "PATCH",
    body: fields,
  });
}

export async function removeMiner(address: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/miners/${encodeURIComponent(address)}`, {
    method: "DELETE",
  });
}

export async function getMinerDetail(address: string, range: RangeKey): Promise<MinerDetailResponse> {
  return request<MinerDetailResponse>(
    `/api/miners/${encodeURIComponent(address)}?range=${encodeURIComponent(range)}`,
  );
}

export async function getHistory(
  address: string,
  range: RangeKey,
  metric = "cap",
): Promise<HistoryResponse> {
  return request<HistoryResponse>(
    `/api/history?address=${encodeURIComponent(address)}&range=${encodeURIComponent(
      range,
    )}&metric=${encodeURIComponent(metric)}`,
  );
}

export async function getStatus(): Promise<StatusResponse> {
  return request<StatusResponse>("/api/status");
}

export async function refresh(address?: string): Promise<{ ok: boolean; queued: boolean }> {
  return request<{ ok: boolean; queued: boolean }>("/api/refresh", {
    method: "POST",
    body: address ? { address } : {},
  });
}
