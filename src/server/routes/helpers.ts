import { ageSeconds } from "../lib/time";
import type { MinerConfigRow, MinerStateRow } from "../db/repository";
import type {
  Alert,
  CollectorStatus,
  GpuModel,
  MinerRow,
  NetworkInfo,
  Summary,
  UpgradeStatus,
} from "../../shared/types";
import { h100eFromGn, shortAddress, weiToFlopNumber } from "../../shared/format";

export function parseGpuModels(json: string | null): GpuModel[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    const result: GpuModel[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const name = typeof record.name === "string" ? record.name : "Unknown GPU";
      const count = typeof record.count === "number" ? record.count : 1;
      const memoryMib = typeof record.memoryMib === "number" ? record.memoryMib : null;
      result.push({ name, count, memoryMib });
    }
    return result;
  } catch {
    return [];
  }
}

function normalizeAvailability(value: string | null): "online" | "offline" | "unknown" {
  if (value === "online" || value === "offline") return value;
  return "unknown";
}

function normalizeUpgradeStatus(value: string | null): UpgradeStatus {
  if (value === "current" || value === "outdated" || value === "required" || value === "unknown") {
    return value;
  }
  return "unknown";
}

export function toMinerRow(
  miner: MinerConfigRow,
  state: MinerStateRow | null,
  uptime24h: number | null,
): MinerRow {
  const capGn = state?.cap_gn ?? null;
  return {
    address: miner.address,
    label: miner.label || shortAddress(miner.address),
    enabled: miner.enabled === 1,
    availability: normalizeAvailability(state?.availability ?? null),
    lastGoodAt: state?.last_good_at ?? null,
    dataAgeSeconds: ageSeconds(state?.last_good_at ?? null),
    capGn,
    h100e: state?.h100e ?? h100eFromGn(capGn),
    selfStakeWei: state?.self_stake_wei ?? null,
    sponsoredStakeWei: state?.sponsored_stake_wei ?? null,
    delegatedStakeWei: state?.delegated_stake_wei ?? null,
    totalStakeWei: state?.total_stake_wei ?? null,
    totalStakeFlop: state?.stake_flop ?? null,
    balanceWei: state?.balance_wei ?? null,
    balanceFlop: state?.balance_flop ?? null,
    totalRewardsWei: state?.total_rewards_wei ?? null,
    totalRewardsFlop: state?.rewards_flop ?? weiToFlopNumber(state?.total_rewards_wei),
    totalSlashedWei: state?.total_slashed_wei ?? null,
    totalSlashedFlop: weiToFlopNumber(state?.total_slashed_wei),
    strikes: state?.strikes ?? null,
    gpuCount: state?.gpu_count ?? null,
    gpuModels: parseGpuModels(state?.gpu_models_json ?? null),
    version: state?.version ?? null,
    minVersion: state?.min_version ?? null,
    latestVersion: state?.latest_version ?? null,
    upgradeStatus: normalizeUpgradeStatus(state?.upgrade_status ?? null),
    lastSeenAt: state?.last_seen_at ?? null,
    lastJobAt: state?.last_job_at ?? null,
    lastJobKind: state?.last_job_kind ?? null,
    registeredBlock: state?.registered_block ?? null,
    isActive: state?.is_active === null || state?.is_active === undefined ? null : state.is_active === 1,
    blacklisted:
      state?.blacklisted === null || state?.blacklisted === undefined
        ? null
        : state.blacklisted === 1,
    calibrationPhase: state?.calibration_phase ?? null,
    leaseState: state?.lease_state ?? null,
    calibrationExpiresBlock: state?.calibration_expires_block ?? null,
    calibrationExpiresAt: state?.calibration_expires_at ?? null,
    uptime24h,
    error: state?.error ?? null,
    pollFailCount: state?.fail_count ?? 0,
  };
}

export function buildNetworkInfo(repo: {
  latestNetworkSnapshot: () => import("../db/repository").NetworkSnapshotRow | null;
  latestNetworkCapacity: () => import("../db/repository").NetworkCapacityRow | null;
}): NetworkInfo {
  const snapshot = repo.latestNetworkSnapshot();
  const capacity = repo.latestNetworkCapacity();
  return {
    calibratedGn: capacity?.calibrated_gn ?? snapshot?.calibrated_gn ?? null,
    qualifiedMiners: capacity?.qualified_miners ?? snapshot?.qualified_miners ?? null,
    registeredMiners: snapshot?.registered_miners ?? null,
    activeValidators: snapshot?.active_validators ?? null,
    latestBlock: snapshot?.latest_block ?? null,
    avgBlockTimeMs: snapshot?.avg_block_time_ms ?? null,
    updatedAt: Math.max(capacity?.ts ?? 0, snapshot?.ts ?? 0) || null,
  };
}

export function buildSummary(rows: MinerRow[], network: NetworkInfo): Summary {
  let online = 0;
  let offline = 0;
  let unknown = 0;
  let totalCapGn = 0;
  let onlineCapGn = 0;
  let totalH100e = 0;
  let totalStakeFlop = 0;
  let totalBalanceFlop = 0;
  let totalGpus = 0;
  let totalRewardsFlop = 0;
  let uptimeSum = 0;
  let uptimeCount = 0;
  let lastGoodAt: number | null = null;

  for (const row of rows) {
    if (row.availability === "online") online += 1;
    else if (row.availability === "offline") offline += 1;
    else unknown += 1;
    if (row.capGn !== null) {
      totalCapGn += row.capGn;
      if (row.availability === "online") onlineCapGn += row.capGn;
    }
    if (row.h100e !== null) totalH100e += row.h100e;
    if (row.totalStakeFlop !== null) totalStakeFlop += row.totalStakeFlop;
    if (row.balanceFlop !== null) totalBalanceFlop += row.balanceFlop;
    if (row.gpuCount !== null) totalGpus += row.gpuCount;
    if (row.totalRewardsFlop !== null) totalRewardsFlop += row.totalRewardsFlop;
    if (row.uptime24h !== null) {
      uptimeSum += row.uptime24h;
      uptimeCount += 1;
    }
    if (row.lastGoodAt !== null && (lastGoodAt === null || row.lastGoodAt > lastGoodAt)) {
      lastGoodAt = row.lastGoodAt;
    }
  }

  return {
    total: rows.length,
    online,
    offline,
    unknown,
    totalCapGn,
    onlineCapGn,
    totalH100e,
    totalStakeFlop,
    totalBalanceFlop,
    totalGpus,
    totalRewardsFlop,
    uptime24h: uptimeCount > 0 ? uptimeSum / uptimeCount : null,
    networkCalibratedGn: network.calibratedGn,
    networkShare:
      network.calibratedGn && network.calibratedGn > 0 ? onlineCapGn / network.calibratedGn : null,
    networkQualifiedMiners: network.qualifiedMiners,
    calibratedAt: network.updatedAt,
    dataAgeSeconds: ageSeconds(lastGoodAt),
    lastGoodAt,
  };
}

export function buildAlerts(
  rows: MinerRow[],
  status: CollectorStatus,
  pollIntervalSeconds: number,
  now = Date.now(),
): Alert[] {
  const alerts: Alert[] = [];
  if (rows.length === 0) {
    return [
      {
        level: "info",
        code: "no_miners",
        message: "还没有添加矿机。进入「矿机管理」添加 SS58 地址后开始采集。",
      },
    ];
  }

  const offline = rows.filter((row) => row.availability === "offline");
  if (offline.length > 0) {
    alerts.push({
      level: "warning",
      code: "miners_offline",
      message: `${offline.length} 台矿机当前离线或不可用`,
      addresses: offline.slice(0, 20).map((row) => row.address),
      params: { count: offline.length },
    });
  }

  const unknown = rows.filter((row) => row.availability === "unknown");
  if (unknown.length > 0) {
    alerts.push({
      level: "warning",
      code: "miners_unknown",
      message: `${unknown.length} 台上游状态未知，已保留最后好值`,
      addresses: unknown.slice(0, 20).map((row) => row.address),
      params: { count: unknown.length },
    });
  }

  const staleThreshold = Math.max(15 * 60_000, pollIntervalSeconds * 1000 * 3);
  const stale = rows.filter(
    (row) => row.lastGoodAt !== null && now - row.lastGoodAt > staleThreshold,
  );
  if (stale.length > 0) {
    alerts.push({
      level: "warning",
      code: "miners_stale",
      message: `${stale.length} 台矿机数据超过 ${Math.round(staleThreshold / 60_000)} 分钟未更新`,
      addresses: stale.slice(0, 20).map((row) => row.address),
      params: { count: stale.length, minutes: Math.round(staleThreshold / 60_000) },
    });
  }

  const noRecentJob = rows.filter(
    (row) =>
      row.availability === "online" &&
      row.lastJobAt !== null &&
      now - row.lastJobAt > 2 * 60 * 60 * 1000,
  );
  if (noRecentJob.length > 0) {
    alerts.push({
      level: "info",
      code: "no_recent_job",
      message: `${noRecentJob.length} 台在线矿机超过 2 小时没有新 job`,
      addresses: noRecentJob.slice(0, 20).map((row) => row.address),
      params: { count: noRecentJob.length },
    });
  }

  const expiringSoon = rows.filter(
    (row) =>
      row.calibrationExpiresAt !== null &&
      row.calibrationExpiresAt > now &&
      row.calibrationExpiresAt - now < 7 * 24 * 60 * 60 * 1000,
  );
  const expired = rows.filter(
    (row) => row.calibrationExpiresAt !== null && row.calibrationExpiresAt <= now,
  );
  if (expired.length > 0) {
    alerts.push({
      level: "critical",
      code: "calibration_expired",
      message: `${expired.length} 台矿机校准租约已到期或即将失效`,
      addresses: expired.slice(0, 20).map((row) => row.address),
      params: { count: expired.length },
    });
  }
  if (expiringSoon.length > 0) {
    alerts.push({
      level: "warning",
      code: "calibration_expiring",
      message: `${expiringSoon.length} 台矿机校准租约将在 7 天内到期`,
      addresses: expiringSoon.slice(0, 20).map((row) => row.address),
      params: { count: expiringSoon.length },
    });
  }

  const upgradeRequired = rows.filter((row) => row.upgradeStatus === "required");
  if (upgradeRequired.length > 0) {
    alerts.push({
      level: "warning",
      code: "version_upgrade_required",
      message: `${upgradeRequired.length} 台矿机 worker 版本低于最低要求`,
      addresses: upgradeRequired.slice(0, 20).map((row) => row.address),
      params: { count: upgradeRequired.length },
    });
  }

  const risky = rows.filter((row) => row.blacklisted === true || (row.strikes ?? 0) > 0);
  if (risky.length > 0) {
    alerts.push({
      level: "critical",
      code: "miner_risk",
      message: `${risky.length} 台矿机存在 strikes 或黑名单状态`,
      addresses: risky.slice(0, 20).map((row) => row.address),
      params: { count: risky.length },
    });
  }

  if (status.circuitOpenUntil && status.circuitOpenUntil > now) {
    alerts.push({
      level: "critical",
      code: "upstream_circuit_open",
      message: `上游请求已熔断，预计 ${new Date(status.circuitOpenUntil).toLocaleTimeString(
        "zh-CN",
        { hour: "2-digit", minute: "2-digit" },
      )} 后重试`,
      params: { until: status.circuitOpenUntil },
    });
  } else if (
    status.lastMinerSuccessAt !== null &&
    now - status.lastMinerSuccessAt > staleThreshold
  ) {
    alerts.push({
      level: "critical",
      code: "upstream_stale",
      message: `${Math.round((now - status.lastMinerSuccessAt) / 60_000)} 分钟没有成功采集到矿机数据，面板正在使用缓存`,
      params: { minutes: Math.round((now - status.lastMinerSuccessAt) / 60_000) },
    });
  } else if (
    status.lastError &&
    (status.lastMinerSuccessAt === null || now - status.lastMinerSuccessAt > 5 * 60_000)
  ) {
    const detail = status.lastError.length > 120 ? `${status.lastError.slice(0, 120)}…` : status.lastError;
    alerts.push({
      level: "warning",
      code: "upstream_error",
      message: `上游请求失败，正在展示最后好值：${detail}`,
      params: { detail },
    });
  }

  return alerts;
}
