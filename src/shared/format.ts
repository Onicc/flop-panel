export const FLOP_DECIMALS = 18;
const WEI = 10n ** 18n;

export function parseWei(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value) && Number.isInteger(value)) {
    return BigInt(value);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

export function weiToFlopNumber(value: unknown): number | null {
  const parsed = parseWei(value);
  if (parsed === null) return null;
  const whole = parsed / WEI;
  const fraction = parsed % WEI;
  const numeric = Number(whole) + Number(fraction) / Number(WEI);
  return Number.isFinite(numeric) ? numeric : null;
}

export function addWei(values: Array<unknown>): string | null {
  let total = 0n;
  let found = false;
  for (const value of values) {
    const parsed = parseWei(value);
    if (parsed !== null) {
      total += parsed;
      found = true;
    }
  }
  return found ? total.toString() : null;
}

function groupThousands(value: string): string {
  const negative = value.startsWith("-");
  const digits = negative ? value.slice(1) : value;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return negative ? `-${grouped}` : grouped;
}

export function formatFlop(value: string | number | null | undefined, digits = 2): string {
  if (value === null || value === undefined) return "—";
  const parsed = typeof value === "string" ? parseWei(value) : null;
  if (parsed === null) {
    const numeric = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(numeric)) return "—";
    return numeric.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    });
  }
  const negative = parsed < 0n;
  const absolute = negative ? -parsed : parsed;
  const whole = absolute / WEI;
  const fraction = absolute % WEI;
  let fractionText = fraction.toString().padStart(FLOP_DECIMALS, "0").slice(0, digits);
  fractionText = fractionText.replace(/0+$/, "");
  const wholeText = groupThousands(whole.toString());
  const result = fractionText ? `${wholeText}.${fractionText}` : wholeText;
  return negative ? `-${result}` : result;
}

export function formatFlopCompact(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const numeric = typeof value === "number" ? value : weiToFlopNumber(value);
  if (numeric === null || !Number.isFinite(numeric)) return "—";
  const absolute = Math.abs(numeric);
  const sign = numeric < 0 ? "-" : "";
  if (absolute >= 1_000_000_000) return `${sign}${(absolute / 1_000_000_000).toFixed(2)}B`;
  if (absolute >= 1_000_000) return `${sign}${(absolute / 1_000_000).toFixed(2)}M`;
  if (absolute >= 1_000) return `${sign}${(absolute / 1_000).toFixed(2)}K`;
  return `${sign}${absolute.toFixed(absolute < 10 ? 3 : 1)}`;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatCompact(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const absolute = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (absolute >= 1_000_000_000) return `${sign}${(absolute / 1_000_000_000).toFixed(digits)}B`;
  if (absolute >= 1_000_000) return `${sign}${(absolute / 1_000_000).toFixed(digits)}M`;
  if (absolute >= 1_000) return `${sign}${(absolute / 1_000).toFixed(digits)}K`;
  return `${sign}${absolute.toFixed(absolute < 10 ? 2 : 0)}`;
}

export function formatGn(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${formatCompact(value, 2)} Gₙ/s`;
}

export function formatH100e(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(2);
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function shortAddress(address: string | null | undefined, head = 6, tail = 6): string {
  if (!address) return "—";
  if (address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function formatRelative(ts: number | null | undefined, now = Date.now()): string {
  if (ts === null || ts === undefined || !Number.isFinite(ts)) return "—";
  const deltaSeconds = Math.round((now - ts) / 1000);
  if (deltaSeconds < -30) return "刚刚";
  if (deltaSeconds < 45) return "刚刚";
  if (deltaSeconds < 90) return "1 分钟前";
  const minutes = Math.round(deltaSeconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} 天前`;
  const months = Math.round(days / 30);
  return `${months} 个月前`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  const value = Math.max(0, Math.round(seconds));
  if (value < 60) return `${value} 秒`;
  const minutes = Math.floor(value / 60);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} 小时`;
  const days = Math.floor(hours / 24);
  return `${days} 天`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (ts === null || ts === undefined || !Number.isFinite(ts)) return "—";
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`;
}

export function formatTime(ts: number | null | undefined): string {
  if (ts === null || ts === undefined || !Number.isFinite(ts)) return "—";
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function h100eFromGn(capGn: number | null | undefined): number | null {
  if (capGn === null || capGn === undefined || !Number.isFinite(capGn)) return null;
  return capGn / 400_000;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
