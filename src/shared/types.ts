export type RangeKey = "1h" | "24h" | "7d" | "30d" | "all";
export type MetricKey =
  | "cap"
  | "online"
  | "balance"
  | "stake"
  | "gpu_count"
  | "rewards"
  | "network_share";
export type Availability = "online" | "offline" | "unknown";
export type UpgradeStatus = "current" | "outdated" | "required" | "unknown";
export type EventKind = "calibration" | "staking";

export interface GpuModel {
  name: string;
  count: number;
  memoryMib?: number | null;
}

export interface MinerRow {
  address: string;
  label: string;
  enabled: boolean;
  availability: Availability;
  lastGoodAt: number | null;
  dataAgeSeconds: number | null;
  capGn: number | null;
  h100e: number | null;
  selfStakeWei: string | null;
  sponsoredStakeWei: string | null;
  delegatedStakeWei: string | null;
  totalStakeWei: string | null;
  totalStakeFlop: number | null;
  balanceWei: string | null;
  balanceFlop: number | null;
  totalRewardsWei: string | null;
  totalRewardsFlop: number | null;
  totalSlashedWei: string | null;
  totalSlashedFlop: number | null;
  strikes: number | null;
  gpuCount: number | null;
  gpuModels: GpuModel[];
  version: string | null;
  minVersion: string | null;
  latestVersion: string | null;
  upgradeStatus: UpgradeStatus;
  lastSeenAt: number | null;
  lastJobAt: number | null;
  lastJobKind: string | null;
  registeredBlock: number | null;
  isActive: boolean | null;
  blacklisted: boolean | null;
  calibrationPhase: string | null;
  leaseState: string | null;
  calibrationExpiresBlock: number | null;
  calibrationExpiresAt: number | null;
  uptime24h: number | null;
  error: string | null;
  pollFailCount: number;
}

export interface Summary {
  total: number;
  online: number;
  offline: number;
  unknown: number;
  totalCapGn: number;
  onlineCapGn: number;
  totalH100e: number;
  totalStakeFlop: number;
  totalBalanceFlop: number;
  totalGpus: number;
  totalRewardsFlop: number;
  uptime24h: number | null;
  networkCalibratedGn: number | null;
  networkShare: number | null;
  networkQualifiedMiners: number | null;
  calibratedAt: number | null;
  dataAgeSeconds: number | null;
  lastGoodAt: number | null;
}

export type AlertLevel = "info" | "warning" | "critical";

export interface Alert {
  level: AlertLevel;
  code: string;
  message: string;
  addresses?: string[];
  params?: Record<string, string | number>;
}

export interface SeriesPoint {
  ts: number;
  value: number | null;
}

export interface Series {
  key: string;
  label: string;
  kind: "live" | "calibration";
  metric: MetricKey;
  points: SeriesPoint[];
}

export interface HistoryCoverage {
  from: number;
  to: number;
  bucketMs: number;
  liveFrom: number | null;
  liveTo: number | null;
  liveCount: number;
  calibrationCount: number;
}

export interface HistoryResponse {
  range: RangeKey;
  metric: MetricKey;
  coverage: HistoryCoverage;
  series: Series[];
}

export interface NetworkInfo {
  calibratedGn: number | null;
  qualifiedMiners: number | null;
  registeredMiners: number | null;
  activeValidators: number | null;
  latestBlock: number | null;
  avgBlockTimeMs: number | null;
  updatedAt: number | null;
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

export interface CollectorStatus {
  running: boolean;
  lastCycleAt: number | null;
  lastMinerSuccessAt: number | null;
  lastNetworkSuccessAt: number | null;
  lastError: string | null;
  circuitOpenUntil: number | null;
  pollIntervalSeconds: number;
  queueLength: number;
  nextRunAt: number | null;
  upstreamBaseUrl: string;
  requestsLastHour: number;
  recentRequests: UpstreamRequestInfo[];
}

export interface OverviewResponse {
  generatedAt: number;
  range: RangeKey;
  summary: Summary;
  miners: MinerRow[];
  alerts: Alert[];
  charts: {
    cap: Series[];
    capByMiner: Series[];
    online: Series[];
    balance: Series[];
    stake: Series[];
    calibration: Series[];
    networkShare: Series[];
  };
  status: CollectorStatus;
  network: NetworkInfo;
}

export interface MinerEvent {
  id: number;
  address: string;
  kind: EventKind;
  event: string;
  ts: number;
  blockNumber: number | null;
  capGn: number | null;
  payload: unknown;
}

export interface WorkSession {
  channelId?: string;
  agent?: string;
  status?: string;
  paymentStatus?: string;
  escrowWei?: string;
  modelHash?: string;
}

export interface MinerDetailResponse {
  miner: MinerRow;
  raw: unknown | null;
  events: MinerEvent[];
  history: {
    cap: HistoryResponse;
    online: HistoryResponse;
    balance: HistoryResponse;
    stake: HistoryResponse;
  };
  work: {
    settled: number | null;
    committed: number | null;
    inFlight: number | null;
    recentSessions: WorkSession[];
  };
  sponsorPositions: unknown[];
  stakingActivity: unknown[];
  calibrationEvents: unknown[];
  account: {
    balanceWei: string | null;
    balanceFlop: number | null;
    nonce: number | null;
    txCount: number | null;
    createdAt: number | null;
  } | null;
  status: CollectorStatus;
}

export interface MinerConfig {
  address: string;
  label: string;
  enabled: boolean;
  sortOrder: number;
  createdAt: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface AuthSession {
  authenticated: boolean;
  csrfToken: string;
}

export interface StatusResponse {
  status: CollectorStatus;
  counts: {
    miners: number;
    states: number;
    snapshots: number;
    events: number;
    upstreamEvents: number;
  };
  dbSizeBytes: number;
  uptimeSeconds: number;
  version: string;
  nodeVersion: string;
  serverTime: number;
}

