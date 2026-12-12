import type { MetricKey, RangeKey } from "./types";

export const RANGE_LABELS: Record<RangeKey, string> = {
  "1h": "1 小时",
  "24h": "24 小时",
  "7d": "7 天",
  "30d": "30 天",
  all: "全部",
};

export const METRIC_LABELS: Record<MetricKey, string> = {
  cap: "校准算力",
  online: "在线状态",
  balance: "账户余额",
  stake: "总质押",
  gpu_count: "GPU 数量",
  rewards: "累计奖励",
  network_share: "网络占比",
};

export const RANGE_MS: Record<Exclude<RangeKey, "all">, number> = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

const BUCKET_MS: Record<RangeKey, number> = {
  "1h": 60 * 1000,
  "24h": 5 * 60 * 1000,
  "7d": 30 * 60 * 1000,
  "30d": 2 * 60 * 60 * 1000,
  all: 24 * 60 * 60 * 1000,
};

export function isRangeKey(value: unknown): value is RangeKey {
  return value === "1h" || value === "24h" || value === "7d" || value === "30d" || value === "all";
}

export function bucketMsForRange(range: RangeKey): number {
  return BUCKET_MS[range];
}

export function rangeToWindow(range: RangeKey, now = Date.now()): { from: number; to: number } {
  if (range === "all") {
    return { from: 0, to: now };
  }
  return { from: now - RANGE_MS[range], to: now };
}
