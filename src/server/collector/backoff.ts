export function computeBackoffMs(
  failCount: number,
  options: {
    baseMs?: number;
    capMs?: number;
    jitterRatio?: number;
    random?: () => number;
  } = {},
): number {
  const baseMs = options.baseMs ?? 60_000;
  const capMs = options.capMs ?? 30 * 60_000;
  const jitterRatio = options.jitterRatio ?? 0.2;
  const random = options.random ?? Math.random;
  const exponent = Math.max(0, failCount - 1);
  const raw = Math.min(capMs, baseMs * 2 ** exponent);
  const spread = raw * jitterRatio;
  return Math.round(raw - spread + random() * spread * 2);
}
