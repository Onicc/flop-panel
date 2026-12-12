export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(new Error("aborted"));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function unixNow(): number {
  return Date.now();
}

export function isFresh(ts: number | null | undefined, maxAgeMs: number, now = Date.now()): boolean {
  if (!ts) return false;
  return now - ts <= maxAgeMs;
}

export function ageSeconds(ts: number | null | undefined, now = Date.now()): number | null {
  if (!ts) return null;
  return Math.max(0, Math.round((now - ts) / 1000));
}

export function jitter(value: number, ratio = 0.2): number {
  const spread = value * ratio;
  return value - spread + Math.random() * spread * 2;
}
