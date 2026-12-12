import { addWei, h100eFromGn, weiToFlopNumber } from "../../shared/format";
import type { Availability, GpuModel, WorkSession } from "../../shared/types";
import { UpstreamError } from "./client";

export interface NormalizedMiner {
  address: string;
  availability: Availability;
  capGn: number | null;
  h100e: number | null;
  selfStakeWei: string | null;
  sponsoredStakeWei: string | null;
  delegatedStakeWei: string | null;
  totalStakeWei: string | null;
  stakeFlop: number | null;
  totalRewardsWei: string | null;
  rewardsFlop: number | null;
  totalSlashedWei: string | null;
  strikes: number | null;
  gpuCount: number | null;
  gpuModels: GpuModel[];
  version: string | null;
  lastSeenAt: number | null;
  lastJobAt: number | null;
  lastJobKind: string | null;
  registeredBlock: number | null;
  isActive: boolean | null;
  blacklisted: boolean | null;
  calibrationPhase: string | null;
  leaseState: string | null;
  calibrationExpiresBlock: number | null;
  pouiRank: number | null;
  pouiTotalWeight: string | null;
  gatewayStatus: string | null;
  lastJobLookbackDays: number | null;
  work: {
    settled: number | null;
    committed: number | null;
    inFlight: number | null;
    recentSessions: WorkSession[];
  };
  sponsorPositions: unknown[];
  stakingActivity: unknown[];
  calibrationEvents: unknown[];
  raw: unknown;
}

export interface NormalizedAccount {
  address: string;
  balanceWei: string | null;
  balanceFlop: number | null;
  nonce: number | null;
  txCount: number | null;
  createdAt: number | null;
}

export interface NormalizedStats {
  latestBlock: number | null;
  registeredMiners: number | null;
  activeValidators: number | null;
  totalAccounts: number | null;
  avgBlockTimeMs: number | null;
  tps: number | null;
  totalTransactions: number | null;
}

export interface NormalizedReleases {
  minimum: string | null;
  latest: string | null;
}

export interface NormalizedCapacity {
  ts: number;
  calibratedGn: number | null;
  qualifiedMiners: number | null;
  registeredMiners: number | null;
  sourceBlock: number | null;
  sourceTime: number | null;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return null;
}

function normalizeUnknown(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (normalized === "unknown" || normalized === "unavailable") return null;
  return value;
}

function mapAvailability(value: string | null): Availability {
  if (!value) return "unknown";
  const normalized = value.toLowerCase();
  if (normalized === "online" || normalized === "available") return "online";
  if (normalized === "offline" || normalized === "unavailable" || normalized === "not_connected") {
    return "offline";
  }
  return "unknown";
}

function parseGpus(value: unknown): GpuModel[] {
  const result: GpuModel[] = [];
  for (const item of asArray(value)) {
    const record = asRecord(item);
    if (!record) continue;
    const name = asString(record.name) ?? "Unknown GPU";
    const count = asNumber(record.count) ?? 1;
    if (count <= 0) continue;
    result.push({ name, count, memoryMib: asNumber(record.memoryMib) });
  }
  return result;
}

function parseWork(value: unknown): NormalizedMiner["work"] {
  const work = asRecord(value);
  if (!work) {
    return { settled: null, committed: null, inFlight: null, recentSessions: [] };
  }
  const sessions = asArray(work.recentSessions).map((item) => {
    const session = asRecord(item) ?? {};
    return {
      channelId: asString(session.channelId) ?? undefined,
      agent: asString(session.agent) ?? undefined,
      status: asString(session.status) ?? undefined,
      paymentStatus: asString(session.paymentStatus) ?? undefined,
      escrowWei: asString(session.escrow) ?? undefined,
      modelHash: asString(session.modelHash) ?? undefined,
    } satisfies WorkSession;
  });
  return {
    settled: asNumber(work.settled),
    committed: asNumber(work.committed),
    inFlight: asNumber(work.inFlight),
    recentSessions: sessions.slice(0, 20),
  };
}

export function parseMinerDetail(raw: unknown, expectedAddress: string): NormalizedMiner {
  const record = asRecord(raw);
  if (!record) {
    throw new UpstreamError("schema", "矿机详情不是对象");
  }
  const address = asString(record.address);
  if (!address) {
    throw new UpstreamError("schema", "矿机详情缺少 address");
  }
  if (address !== expectedAddress) {
    throw new UpstreamError("schema", `矿机地址不匹配：期望 ${expectedAddress}，收到 ${address}`);
  }

  const calibration = asRecord(record.calibration);
  const calibrationReport = asRecord(record.calibrationReport);
  const declared = asRecord(record.declaredGpuInventory);
  const workerBuild = asRecord(record.workerBuild);
  const lastJob = asRecord(record.lastJob);
  const gateway = asRecord(record.gateway);
  const lastFinalizedCap =
    asRecord(calibration?.lastFinalizedCap) ?? asRecord(calibrationReport?.lastFinalizedCap);
  const rawCalibrationEvents = asArray(calibrationReport?.events);
  const latestCalibrationEvent =
    rawCalibrationEvents
      .map((item) => asRecord(item))
      .find((item) => item && asNumber(item.capGflopsPerSec) !== null) ?? null;

  const capGn =
    asNumber(calibration?.capGflopsPerSec) ??
    asNumber(calibration?.empiricalCapGflopsPerSec) ??
    asNumber(lastFinalizedCap?.capGflopsPerSec) ??
    asNumber(latestCalibrationEvent?.capGflopsPerSec);
  const gpuModels = parseGpus(declared?.gpus);
  const gpuCount = declared ? gpuModels.reduce((sum, gpu) => sum + gpu.count, 0) : null;
  const availability = mapAvailability(asString(record.availability));
  const lastSeenAt = asNumber(workerBuild?.reportedAt);
  const lastJobAt = asNumber(lastJob?.at);
  const version = asString(workerBuild?.version);
  const registeredBlock = asNumber(record.registeredBlock);
  const isActive = asBoolean(record.isActive);

  const hasEvidence =
    availability !== "unknown" ||
    capGn !== null ||
    version !== null ||
    lastJobAt !== null ||
    registeredBlock !== null ||
    isActive !== null ||
    calibration !== null;
  if (!hasEvidence) {
    throw new UpstreamError("schema", "矿机详情缺少可识别字段，按瞬时异常处理");
  }

  const selfStakeWei = asString(record.selfStake);
  const sponsoredStakeWei = asString(record.sponsoredStake);
  const delegatedStakeWei = asString(record.delegatedStake);
  const totalStakeWei = addWei([selfStakeWei, sponsoredStakeWei, delegatedStakeWei]);
  const totalRewardsWei = asString(record.totalRewards);
  const totalSlashedWei = asString(record.totalSlashed);
  const calibrationEvents = rawCalibrationEvents;
  const stakingActivity = asArray(record.stakingActivity);
  const sponsorPositions = asArray(record.sponsorPositions);

  return {
    address,
    availability,
    capGn,
    h100e: h100eFromGn(capGn),
    selfStakeWei,
    sponsoredStakeWei,
    delegatedStakeWei,
    totalStakeWei,
    stakeFlop: weiToFlopNumber(totalStakeWei),
    totalRewardsWei,
    rewardsFlop: weiToFlopNumber(totalRewardsWei),
    totalSlashedWei,
    strikes: asNumber(record.strikes),
    gpuCount,
    gpuModels,
    version,
    lastSeenAt,
    lastJobAt,
    lastJobKind: asString(lastJob?.kind),
    registeredBlock,
    isActive,
    blacklisted: asBoolean(record.blacklisted),
    calibrationPhase: normalizeUnknown(
      asString(calibration?.phase) ?? asString(calibrationReport?.phase),
    ),
    leaseState: normalizeUnknown(
      asString(calibration?.leaseState) ?? asString(calibrationReport?.leaseState),
    ),
    calibrationExpiresBlock:
      asNumber(calibration?.expiresAtBlock) ?? asNumber(latestCalibrationEvent?.expiresAtBlock),
    pouiRank: asNumber(record.pouiRank),
    pouiTotalWeight: asString(record.pouiTotalWeight),
    gatewayStatus: asString(gateway?.status),
    lastJobLookbackDays: asNumber(record.lastJobLookbackDays),
    work: parseWork(record.work),
    sponsorPositions,
    stakingActivity,
    calibrationEvents,
    raw,
  };
}

export function parseMinerListRow(raw: unknown, expectedAddress: string): Record<string, unknown> | null {
  const record = asRecord(raw);
  if (!record) return null;
  const data = asArray(record.data);
  for (const item of data) {
    const row = asRecord(item);
    if (row && asString(row.address) === expectedAddress) return row;
  }
  return null;
}

export function parseAccount(raw: unknown, expectedAddress: string): NormalizedAccount {
  const record = asRecord(raw);
  if (!record) throw new UpstreamError("schema", "账户详情不是对象");
  const address = asString(record.address);
  if (address !== expectedAddress) {
    throw new UpstreamError("schema", "账户地址不匹配");
  }
  const balanceWei = asString(record.balance);
  if (balanceWei === null) {
    throw new UpstreamError("schema", "账户详情缺少 balance");
  }
  return {
    address,
    balanceWei,
    balanceFlop: weiToFlopNumber(balanceWei),
    nonce: asNumber(record.nonce),
    txCount: asNumber(record.txCount),
    createdAt: asNumber(record.createdAt),
  };
}

export function parseStats(raw: unknown): NormalizedStats {
  const record = asRecord(raw);
  if (!record) throw new UpstreamError("schema", "网络统计不是对象");
  return {
    latestBlock: asNumber(record.latestBlockNumber),
    registeredMiners: asNumber(record.registeredMiners),
    activeValidators: asNumber(record.activeValidators),
    totalAccounts: asNumber(record.totalAccounts),
    avgBlockTimeMs: asNumber(record.avgBlockTime),
    tps: asNumber(record.tps),
    totalTransactions: asNumber(record.totalTransactions),
  };
}

export function parseReleases(raw: unknown): NormalizedReleases {
  const record = asRecord(raw);
  if (!record) return { minimum: null, latest: null };
  const worker = asRecord(record["miner-worker"]) ?? asRecord(record["miner-vllm-toploc"]);
  return {
    minimum: asString(worker?.minimum),
    latest: asString(worker?.latest),
  };
}

export function parseCapacity(raw: unknown): NormalizedCapacity {
  const record = asRecord(raw);
  if (!record) throw new UpstreamError("schema", "容量响应不是对象");
  const current = asRecord(record.current);
  if (!current) throw new UpstreamError("schema", "容量响应缺少 current");
  const calibrated = current.calibratedThroughputGnPerSec;
  const calibratedGn =
    asNumber(calibrated) ?? asNumber(asRecord(calibrated)?.value) ?? null;
  if (calibratedGn === null) {
    throw new UpstreamError("schema", "容量响应缺少 calibratedThroughputGnPerSec");
  }
  const coverage = asRecord(current.coverage);
  const sourceTime = asNumber(current.sourceTime);
  return {
    ts: sourceTime ?? Date.now(),
    calibratedGn,
    qualifiedMiners: asNumber(coverage?.qualifyingMiners),
    registeredMiners: asNumber(coverage?.qualifyingMiners),
    sourceBlock: asNumber(current.sourceBlock),
    sourceTime,
  };
}

export function estimateCalibrationExpiry(
  expiresBlock: number | null,
  latestBlock: number | null,
  avgBlockTimeMs: number | null,
  now = Date.now(),
): number | null {
  if (expiresBlock === null || latestBlock === null || avgBlockTimeMs === null) return null;
  if (!Number.isFinite(avgBlockTimeMs) || avgBlockTimeMs <= 0) return null;
  const remainingBlocks = Math.max(0, expiresBlock - latestBlock);
  return now + remainingBlocks * avgBlockTimeMs;
}

export interface ParsedEvent {
  event: string;
  ts: number;
  blockNumber: number | null;
  capGn: number | null;
  payloadJson: string;
}

export function parseCalibrationEvents(events: unknown[]): ParsedEvent[] {
  const result: ParsedEvent[] = [];
  for (const item of events) {
    const record = asRecord(item);
    if (!record) continue;
    const ts = asNumber(record.timestamp);
    if (ts === null) continue;
    result.push({
      event: asString(record.event) ?? "calibration",
      ts,
      blockNumber: asNumber(record.blockNumber),
      capGn: asNumber(record.capGflopsPerSec),
      payloadJson: JSON.stringify(record),
    });
  }
  return result;
}

export function parseStakingEvents(events: unknown[]): ParsedEvent[] {
  const result: ParsedEvent[] = [];
  for (const item of events) {
    const record = asRecord(item);
    if (!record) continue;
    const ts = asNumber(record.timestamp);
    if (ts === null) continue;
    result.push({
      event: asString(record.event) ?? "staking",
      ts,
      blockNumber: asNumber(record.blockNumber),
      capGn: null,
      payloadJson: JSON.stringify(record),
    });
  }
  return result;
}
