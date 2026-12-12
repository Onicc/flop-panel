import type {
  HistoryCoverage,
  HistoryResponse,
  MetricKey,
  RangeKey,
  Series,
  SeriesPoint,
} from "../../shared/types";
import { bucketMsForRange, rangeToWindow } from "../../shared/ranges";
import type { BucketedSnapshotRow, MinerConfigRow, Repository } from "../db/repository";

function metricValue(row: BucketedSnapshotRow, metric: MetricKey): number | null {
  switch (metric) {
    case "cap":
      return row.cap_gn;
    case "online":
      return row.online;
    case "balance":
      return row.balance_flop;
    case "stake":
      return row.stake_flop;
    case "gpu_count":
      return row.gpu_count;
    case "rewards":
      return row.rewards_flop;
    default:
      return null;
  }
}

export function getUptimeMap(repo: Repository, from: number, to: number): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of repo.getUptime(from, to)) {
    if (row.uptime !== null) map.set(row.address, row.uptime);
  }
  return map;
}

export function buildAggregateSeries(
  repo: Repository,
  miners: MinerConfigRow[],
  range: RangeKey,
  metric: MetricKey,
  now = Date.now(),
): Series[] {
  const { from, to } = rangeToWindow(range, now);
  const bucketMs = bucketMsForRange(range);
  const rows = repo.getBucketedSnapshots(from, to, bucketMs);
  if (miners.length === 0 || rows.length === 0) return [];
  const enabled = new Map(miners.filter((miner) => miner.enabled === 1).map((miner) => [miner.address, miner]));
  const rowsByBucket = new Map<number, Map<string, BucketedSnapshotRow>>();
  for (const row of rows) {
    if (!enabled.has(row.address)) continue;
    const bucketRows = rowsByBucket.get(row.bucket) ?? new Map<string, BucketedSnapshotRow>();
    bucketRows.set(row.address, row);
    rowsByBucket.set(row.bucket, bucketRows);
  }

  const maxAgeMs =
    metric === "online"
      ? 15 * 60 * 1000
      : metric === "cap"
        ? 6 * 60 * 60 * 1000
        : 24 * 60 * 60 * 1000;
  const lastKnown = new Map<string, { value: number; ts: number }>();
  const points: SeriesPoint[] = [];
  for (const bucket of [...rowsByBucket.keys()].sort((a, b) => a - b)) {
    const bucketRows = rowsByBucket.get(bucket)!;
    let total = 0;
    let seen = false;
    for (const address of enabled.keys()) {
      const row = bucketRows.get(address);
      let value = row ? metricValue(row, metric) : null;
      if (value !== null) {
        lastKnown.set(address, { value, ts: bucket });
      } else {
        const previous = lastKnown.get(address);
        if (previous && bucket - previous.ts <= maxAgeMs) value = previous.value;
      }
      if (value !== null) {
        total += value;
        seen = true;
      }
    }
    points.push({ ts: bucket, value: seen ? total : null });
  }

  const label =
    metric === "cap"
      ? "总算力"
      : metric === "online"
        ? "在线矿机数"
        : metric === "balance"
          ? "总余额"
          : metric === "stake"
            ? "总质押"
            : metric === "gpu_count"
              ? "GPU 总数"
              : "累计奖励";

  return [
    {
      key: `total:${metric}`,
      label,
      kind: "live",
      metric,
      points,
    },
  ];
}

export function buildCapByMinerSeries(
  repo: Repository,
  miners: MinerConfigRow[],
  range: RangeKey,
  now = Date.now(),
): Series[] {
  const { from, to } = rangeToWindow(range, now);
  const bucketMs = bucketMsForRange(range);
  const rows = repo.getBucketedSnapshots(from, to, bucketMs);
  if (miners.length === 0 || rows.length === 0) return [];
  const enabled = new Map(
    miners.filter((miner) => miner.enabled === 1).map((miner) => [miner.address, miner]),
  );
  const rowsByBucket = new Map<number, Map<string, BucketedSnapshotRow>>();
  const addresses = new Set<string>();
  for (const row of rows) {
    if (!enabled.has(row.address)) continue;
    addresses.add(row.address);
    const bucketRows = rowsByBucket.get(row.bucket) ?? new Map<string, BucketedSnapshotRow>();
    bucketRows.set(row.address, row);
    rowsByBucket.set(row.bucket, bucketRows);
  }
  if (addresses.size === 0) return [];

  const lastKnown = new Map<string, { value: number; ts: number }>();
  const pointsByAddress = new Map<string, SeriesPoint[]>();
  for (const address of addresses) pointsByAddress.set(address, []);

  for (const bucket of [...rowsByBucket.keys()].sort((a, b) => a - b)) {
    const bucketRows = rowsByBucket.get(bucket)!;
    for (const address of addresses) {
      const row = bucketRows.get(address);
      let value = row?.cap_gn ?? null;
      if (value !== null) {
        lastKnown.set(address, { value, ts: bucket });
      } else {
        const previous = lastKnown.get(address);
        if (previous && bucket - previous.ts <= 6 * 60 * 60 * 1000) value = previous.value;
      }
      pointsByAddress.get(address)!.push({ ts: bucket, value: value ?? 0 });
    }
  }

  const series: Series[] = [];
  for (const [address, points] of pointsByAddress) {
    const miner = enabled.get(address)!;
    series.push({
      key: `${address}:cap`,
      label: miner.label || address,
      kind: "live",
      metric: "cap",
      points,
    });
  }
  return series;
}

export function buildNetworkShareSeries(
  repo: Repository,
  miners: MinerConfigRow[],
  range: RangeKey,
  now = Date.now(),
): Series[] {
  const capTotal = buildAggregateSeries(repo, miners, range, "cap", now)[0];
  if (!capTotal) return [];
  const { from, to } = rangeToWindow(range, now);
  const bucketMs = bucketMsForRange(range);
  const networkBucketMs = Math.max(bucketMs, 60_000);
  const byBucket = new Map<number, number>();
  // Capacity is usually more available than /api/stats; use it as a fallback.
  for (const row of repo.getBucketedNetworkCapacity(from, to, networkBucketMs)) {
    if (row.calibrated_gn !== null && row.calibrated_gn > 0) {
      byBucket.set(row.bucket, row.calibrated_gn);
    }
  }
  for (const row of repo.getBucketedNetworkSnapshots(from, to, networkBucketMs)) {
    if (row.calibrated_gn !== null && row.calibrated_gn > 0) {
      byBucket.set(row.bucket, row.calibrated_gn);
    }
  }
  const network = [...byBucket.entries()]
    .map(([bucket, calibrated_gn]) => ({ bucket, calibrated_gn }))
    .sort((a, b) => a.bucket - b.bucket);
  if (network.length === 0) return [];

  let pointer = 0;
  let lastNetwork: { value: number; ts: number } | null = null;
  const points: SeriesPoint[] = [];
  for (const point of capTotal.points) {
    while (pointer < network.length && network[pointer]!.bucket <= point.ts) {
      const calibrated = network[pointer]!.calibrated_gn;
      if (calibrated !== null && calibrated > 0) {
        lastNetwork = { value: calibrated, ts: network[pointer]!.bucket };
      }
      pointer += 1;
    }
    if (
      lastNetwork &&
      point.ts - lastNetwork.ts <= 2 * 60 * 60 * 1000 &&
      point.value !== null
    ) {
      points.push({ ts: point.ts, value: point.value / lastNetwork.value });
    }
  }
  if (points.length === 0) return [];
  return [
    {
      key: "network_share",
      label: "网络占比",
      kind: "live",
      metric: "network_share",
      points,
    },
  ];
}

export function buildPerMinerSeries(
  repo: Repository,
  miner: MinerConfigRow,
  range: RangeKey,
  metric: MetricKey,
  now = Date.now(),
): Series[] {
  const { from, to } = rangeToWindow(range, now);
  const bucketMs = bucketMsForRange(range);
  const rows = repo.getBucketedSnapshots(from, to, bucketMs).filter((row) => row.address === miner.address);
  if (rows.length === 0) return [];
  return [
    {
      key: `${miner.address}:${metric}`,
      label: miner.label || miner.address,
      kind: "live",
      metric,
      points: rows.map((row) => ({ ts: row.bucket, value: metricValue(row, metric) })),
    },
  ];
}

interface CalibrationPoint {
  ts: number;
  value: number;
}

function calibrationPointsForMiner(
  repo: Repository,
  address: string,
  from: number,
  to: number,
): CalibrationPoint[] {
  const points: CalibrationPoint[] = [];
  const last = repo.getLastCalibrationEvent(address, from);
  const lastCap = last ? Number(last.cap_gn) : null;
  if (lastCap !== null && Number.isFinite(lastCap)) {
    points.push({ ts: from, value: lastCap });
  }
  const events = repo.getCalibrationEventsBetween(address, from, to);
  for (const event of events) {
    const cap = event.cap_gn === null ? null : Number(event.cap_gn);
    const ts = Number(event.ts);
    if (cap === null || !Number.isFinite(cap) || !Number.isFinite(ts)) continue;
    points.push({ ts, value: cap });
  }
  if (points.length > 0) {
    const lastValue = points[points.length - 1]!.value;
    points.push({ ts: to, value: lastValue });
  }
  return points;
}

export function buildCalibrationSeries(
  repo: Repository,
  miners: MinerConfigRow[],
  range: RangeKey,
  now = Date.now(),
  address?: string,
): Series[] {
  const { from, to } = rangeToWindow(range, now);
  if (address) {
    const miner = miners.find((item) => item.address === address);
    if (!miner) return [];
    const points = calibrationPointsForMiner(repo, address, from, to);
    if (points.length === 0) return [];
    return [
      {
        key: `${address}:calibration:cap`,
        label: "校准事件回溯",
        kind: "calibration",
        metric: "cap",
        points,
      },
    ];
  }

  const enabled = miners.filter((miner) => miner.enabled === 1);
  const perMiner = enabled
    .map((miner) => ({
      miner,
      points: calibrationPointsForMiner(repo, miner.address, from, to),
    }))
    .filter((item) => item.points.length > 0);
  if (perMiner.length === 0) return [];

  const timestamps = new Set<number>([from, to]);
  for (const item of perMiner) {
    for (const point of item.points) timestamps.add(point.ts);
  }
  const sorted = [...timestamps].sort((a, b) => a - b);
  const pointers = perMiner.map(() => 0);
  const seriesPoints: SeriesPoint[] = [];

  for (const ts of sorted) {
    let total = 0;
    let known = 0;
    for (let i = 0; i < perMiner.length; i += 1) {
      const points = perMiner[i]!.points;
      while (pointers[i]! < points.length && points[pointers[i]!]!.ts <= ts) {
        pointers[i] = pointers[i]! + 1;
      }
      const index = pointers[i]! - 1;
      if (index >= 0) {
        total += points[index]!.value;
        known += 1;
      }
    }
    if (known > 0) seriesPoints.push({ ts, value: total });
  }

  if (seriesPoints.length === 0) return [];
  return [
    {
      key: "calibration:total",
      label: `校准事件回溯（${perMiner.length} 台）`,
      kind: "calibration",
      metric: "cap",
      points: seriesPoints,
    },
  ];
}

function coverage(
  repo: Repository,
  from: number,
  to: number,
  miners: MinerConfigRow[],
  address?: string,
): HistoryCoverage {
  const row = repo.getSnapshotCoverage(from, to, address);
  let calibrationCount = 0;
  const targets = address
    ? miners.filter((miner) => miner.address === address)
    : miners.filter((miner) => miner.enabled === 1);
  for (const miner of targets) {
    calibrationCount += repo.getCalibrationEventsBetween(miner.address, from, to).length;
  }
  return {
    from,
    to,
    bucketMs: 0,
    liveFrom: row.min_ts,
    liveTo: row.max_ts,
    liveCount: Number(row.count ?? 0),
    calibrationCount,
  };
}

export function buildHistory(
  repo: Repository,
  miners: MinerConfigRow[],
  options: {
    range: RangeKey;
    metric: MetricKey;
    address?: string;
    includeCalibration?: boolean;
    now?: number;
  },
): HistoryResponse {
  const now = options.now ?? Date.now();
  const { from, to } = rangeToWindow(options.range, now);
  const bucketMs = bucketMsForRange(options.range);
  const series = options.address
    ? (() => {
        const miner = miners.find((item) => item.address === options.address);
        return miner ? buildPerMinerSeries(repo, miner, options.range, options.metric, now) : [];
      })()
    : buildAggregateSeries(repo, miners, options.range, options.metric, now);

  if (options.includeCalibration && options.metric === "cap") {
    series.push(
      ...buildCalibrationSeries(repo, miners, options.range, now, options.address),
    );
  }

  const resultCoverage = coverage(repo, from, to, miners, options.address);
  return {
    range: options.range,
    metric: options.metric,
    coverage: { ...resultCoverage, bucketMs },
    series,
  };
}
