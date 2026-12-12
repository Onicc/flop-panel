import { h100eFromGn, shortAddress, weiToFlopNumber } from "../../shared/format";
import type { CollectorStatus, UpstreamRequestInfo } from "../../shared/types";
import type { AppConfig } from "../config";
import type { Repository, SqlValue } from "../db/repository";
import { jitter, sleep } from "../lib/time";
import type { AppLogger } from "../logger";
import {
  UpstreamClient,
  UpstreamError,
  errorMessage,
  isRetryableError,
} from "../upstream/client";
import {
  estimateCalibrationExpiry,
  parseAccount,
  parseCalibrationEvents,
  parseCapacity,
  parseMinerDetail,
  parseMinerListRow,
  parseReleases,
  parseStakingEvents,
  parseStats,
} from "../upstream/parse";
import { computeUpgradeStatus } from "../upstream/version";
import { computeBackoffMs } from "./backoff";
import { SlidingWindowLimiter } from "./limiter";

const SNAPSHOT_MIN_INTERVAL_MS = 60_000;
const RETENTION_SNAPSHOT_DAYS = 730;
const RETENTION_UPSTREAM_DAYS = 7;
const RETENTION_AUDIT_DAYS = 90;
const CIRCUIT_FAILURE_THRESHOLD = 8;

interface CollectorDeps {
  config: AppConfig;
  repo: Repository;
  client: UpstreamClient;
  logger: AppLogger;
  limiter?: SlidingWindowLimiter;
  retryDelaysMs?: number[];
}

export class Collector {
  private readonly config: AppConfig;
  private readonly repo: Repository;
  private readonly client: UpstreamClient;
  private readonly logger: AppLogger;
  private readonly limiter: SlidingWindowLimiter;
  private readonly retryDelaysMs: number[];
  private readonly inFlight = new Map<string, Promise<void>>();
  private readonly nextAttemptAt = new Map<string, number>();
  private readonly abort = new AbortController();

  private running = false;
  private tickPromise: Promise<void> | null = null;
  private nextNetworkAt = 0;
  private nextCapacityAt = 0;
  private nextReleasesAt = 0;
  private lastPruneAt = 0;
  private lastCycleAt: number | null = null;
  private lastMinerSuccessAt: number | null = null;
  private lastNetworkSuccessAt: number | null = null;
  private lastError: string | null = null;
  private circuitOpenUntil: number | null = null;
  private nextRunAt: number | null = null;
  private consecutiveFailures = 0;

  constructor(deps: CollectorDeps) {
    this.config = deps.config;
    this.repo = deps.repo;
    this.client = deps.client;
    this.logger = deps.logger;
    this.limiter =
      deps.limiter ??
      new SlidingWindowLimiter(
        deps.config.maxRequestsPerMinute,
        deps.config.maxRequestsPerHour,
      );
    this.retryDelaysMs = deps.retryDelaysMs ?? [2000, 8000];
  }

  start(): void {
    if (!this.config.collectorEnabled) {
      this.logger.info("collector disabled by COLLECTOR_ENABLED");
      return;
    }
    if (this.running) return;
    this.running = true;
    this.logger.info(
      {
        pollIntervalSeconds: this.config.pollIntervalSeconds,
        maxRequestsPerMinute: this.config.maxRequestsPerMinute,
        maxRequestsPerHour: this.config.maxRequestsPerHour,
        upstream: this.config.upstreamBaseUrl,
      },
      "collector started",
    );
    void this.loop();
  }

  async stop(): Promise<void> {
    this.running = false;
    this.abort.abort();
    await Promise.allSettled([...this.inFlight.values()]);
    this.logger.info("collector stopped");
  }

  get isRunning(): boolean {
    return this.running;
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        await this.runTick();
      } catch (error) {
        this.lastError = errorMessage(error);
        this.logger.error({ error }, "collector tick failed");
      }
      const waitMs = Math.max(
        5_000,
        Math.min(30_000, (this.config.pollIntervalSeconds * 1000) / 6),
      );
      this.nextRunAt = Date.now() + waitMs;
      try {
        await sleep(waitMs, this.abort.signal);
      } catch {
        break;
      }
    }
  }

  runTick(): Promise<void> {
    if (this.tickPromise) return this.tickPromise;
    this.tickPromise = this.doTick().finally(() => {
      this.tickPromise = null;
    });
    return this.tickPromise;
  }

  private async doTick(): Promise<void> {
    const now = Date.now();
    this.lastCycleAt = now;

    if (this.circuitOpenUntil && now < this.circuitOpenUntil) {
      this.nextRunAt = this.circuitOpenUntil;
      return;
    }

    // Network context is cheap and must not be starved by repeated miner
    // failures/backoff, so collect it before the sequential miner pass.
    await this.pollReleasesIfDue(now);
    await this.pollNetworkIfDue(now);

    const miners = this.repo.listMiners();
    for (const miner of miners) {
      if (!this.running) return;
      if (this.circuitOpenUntil && Date.now() < this.circuitOpenUntil) return;
      const next = this.nextAttemptAt.get(miner.address) ?? 0;
      if (next > Date.now()) continue;
      await this.pollMiner(miner.address, false);
    }

    await this.pruneIfDue();
  }

  private async pollReleasesIfDue(now: number): Promise<void> {
    if (now < this.nextReleasesAt) return;
    try {
      const response = await this.fetchWithRetry(
        () => this.client.getOperatorReleases(),
        "operator-releases",
        1,
      );
      const releases = parseReleases(response.data);
      if (releases.minimum) this.repo.setMeta("releases.minimum", releases.minimum);
      if (releases.latest) this.repo.setMeta("releases.latest", releases.latest);
      this.nextReleasesAt = Date.now() + this.config.releasesIntervalSeconds * 1000;
      this.recordSuccess();
    } catch (error) {
      this.nextReleasesAt = Date.now() + 30 * 60_000;
      this.lastError = errorMessage(error);
      this.logger.debug({ error: errorMessage(error) }, "operator releases unavailable");
    }
  }

  private async pollNetworkIfDue(now: number): Promise<void> {
    // Capacity first so the network snapshot created below has a calibrated value.
    if (now >= this.nextCapacityAt) {
      try {
        const response = await this.fetchWithRetry(
          () => this.client.getMiningCapacity(),
          "mining-capacity",
          1,
        );
        const capacity = parseCapacity(response.data);
        this.repo.upsertNetworkCapacity({
          ts: capacity.ts,
          calibratedGn: capacity.calibratedGn,
          declaredH100e: null,
          qualifiedMiners: capacity.qualifiedMiners,
          sourceBlock: capacity.sourceBlock,
          sourceTime: capacity.sourceTime,
        });
        this.nextCapacityAt = Date.now() + this.config.capacityIntervalSeconds * 1000;
        this.recordSuccess();
      } catch (error) {
        this.nextCapacityAt = Date.now() + 10 * 60_000;
        this.lastError = errorMessage(error);
        this.logger.debug({ error: errorMessage(error) }, "network capacity unavailable");
      }
    }

    if (now >= this.nextNetworkAt) {
      try {
        const response = await this.fetchWithRetry(() => this.client.getStats(), "stats", 1);
        const stats = parseStats(response.data);
        this.repo.upsertNetworkSnapshot({
          ts: Date.now(),
          calibratedGn: this.repo.latestNetworkCapacity()?.calibrated_gn ?? null,
          qualifiedMiners: stats.registeredMiners,
          registeredMiners: stats.registeredMiners,
          activeValidators: stats.activeValidators,
          latestBlock: stats.latestBlock,
          avgBlockTimeMs: stats.avgBlockTimeMs,
          totalAccounts: stats.totalAccounts,
        });
        this.lastNetworkSuccessAt = Date.now();
        this.nextNetworkAt = Date.now() + jitter(this.config.networkIntervalSeconds * 1000, 0.1);
        this.recordSuccess();
      } catch (error) {
        this.nextNetworkAt = Date.now() + 5 * 60_000;
        this.lastError = errorMessage(error);
        this.logger.debug({ error: errorMessage(error) }, "network stats unavailable");
      }
    }
  }

  private pollMiner(address: string, force: boolean): Promise<void> {
    const existing = this.inFlight.get(address);
    if (existing) return existing;
    const promise = this.doPollMiner(address, force).finally(() => {
      this.inFlight.delete(address);
    });
    this.inFlight.set(address, promise);
    return promise;
  }

  private async doPollMiner(address: string, force: boolean): Promise<void> {
    const label = shortAddress(address, 5, 4);
    let detailResponse;
    try {
      detailResponse = await this.fetchWithRetry(
        () => this.client.getMiner(address),
        `miner:${label}`,
        2,
      );
    } catch (error) {
      await this.handleMinerFailure(address, error);
      return;
    }

    let miner;
    try {
      miner = parseMinerDetail(detailResponse.data, address);
    } catch (error) {
      await this.handleMinerFailure(address, error);
      return;
    }

    const now = Date.now();
    const previous = this.repo.getState(address);

    let account = null;
    const balanceDue =
      force ||
      !previous?.balance_updated_at ||
      now - previous.balance_updated_at >= this.config.balanceIntervalSeconds * 1000;
    if (balanceDue) {
      try {
        const accountResponse = await this.fetchWithRetry(
          () => this.client.getAccount(address),
          `account:${label}`,
          1,
        );
        account = parseAccount(accountResponse.data, address);
      } catch (error) {
        this.logger.debug({ address: label, error: errorMessage(error) }, "account poll failed");
      }
    }

    const minVersion = this.repo.getMeta("releases.minimum") ?? previous?.min_version ?? null;
    const latestVersion = this.repo.getMeta("releases.latest") ?? previous?.latest_version ?? null;

    const capGn = miner.capGn ?? previous?.cap_gn ?? null;
    const h100e = capGn === null ? previous?.h100e ?? null : h100eFromGn(capGn);
    const selfStakeWei = miner.selfStakeWei ?? previous?.self_stake_wei ?? null;
    const sponsoredStakeWei = miner.sponsoredStakeWei ?? previous?.sponsored_stake_wei ?? null;
    const delegatedStakeWei = miner.delegatedStakeWei ?? previous?.delegated_stake_wei ?? null;
    const totalStakeWei = miner.totalStakeWei ?? previous?.total_stake_wei ?? null;
    const stakeFlop = weiToFlopNumber(totalStakeWei) ?? previous?.stake_flop ?? null;
    const totalRewardsWei = miner.totalRewardsWei ?? previous?.total_rewards_wei ?? null;
    const rewardsFlop = miner.rewardsFlop ?? previous?.rewards_flop ?? null;
    const totalSlashedWei = miner.totalSlashedWei ?? previous?.total_slashed_wei ?? null;
    const strikes = miner.strikes ?? previous?.strikes ?? null;
    const version = miner.version ?? previous?.version ?? null;
    const lastSeenAt = miner.lastSeenAt ?? previous?.last_seen_at ?? null;
    const lastJobAt = miner.lastJobAt ?? previous?.last_job_at ?? null;
    const lastJobKind = miner.lastJobKind ?? previous?.last_job_kind ?? null;
    const registeredBlock = miner.registeredBlock ?? previous?.registered_block ?? null;
    const isActive =
      miner.isActive ?? (previous?.is_active === null || previous?.is_active === undefined ? null : previous.is_active === 1);
    const blacklisted =
      miner.blacklisted ??
      (previous?.blacklisted === null || previous?.blacklisted === undefined
        ? null
        : previous.blacklisted === 1);
    const calibrationPhase = miner.calibrationPhase ?? previous?.calibration_phase ?? null;
    const leaseState = miner.leaseState ?? previous?.lease_state ?? null;
    const calibrationExpiresBlock =
      miner.calibrationExpiresBlock ?? previous?.calibration_expires_block ?? null;
    const pouiRank = miner.pouiRank ?? previous?.poui_rank ?? null;
    const pouiTotalWeight = miner.pouiTotalWeight ?? previous?.poui_total_weight ?? null;
    const availability =
      miner.availability !== "unknown"
        ? miner.availability
        : previous?.availability === "online" || previous?.availability === "offline"
          ? previous.availability
          : "unknown";

    const gpuInventoryChanged =
      miner.gpuCount !== null &&
      (miner.gpuCount > 0 ||
        previous?.gpu_count === null ||
        previous?.gpu_count === undefined);
    const gpuCount = gpuInventoryChanged ? miner.gpuCount : previous?.gpu_count ?? null;
    const gpuModelsJson = gpuInventoryChanged
      ? JSON.stringify(miner.gpuModels)
      : previous?.gpu_models_json ?? null;

    const upgradeStatus = computeUpgradeStatus(version, minVersion, latestVersion);
    const network = this.repo.latestNetworkSnapshot();
    const calibrationExpiresAt =
      estimateCalibrationExpiry(
        calibrationExpiresBlock,
        network?.latest_block ?? null,
        network?.avg_block_time_ms ?? null,
        now,
      ) ?? previous?.calibration_expires_at ?? null;

    const balanceWei = account?.balanceWei ?? previous?.balance_wei ?? null;
    const balanceFlop = account?.balanceFlop ?? previous?.balance_flop ?? null;
    const balanceUpdatedAt = account ? now : previous?.balance_updated_at ?? null;

    const partial =
      (miner.capGn === null && previous?.cap_gn !== null) ||
      (miner.version === null && previous?.version !== null) ||
      (miner.calibrationExpiresBlock === null && previous?.calibration_expires_block !== null);
    const stateError = partial ? "上游本次返回部分字段，已保留最后好值" : null;

    const state: Record<string, SqlValue> = {
      address: miner.address,
      last_good_at: now,
      last_attempt_at: now,
      fail_count: 0,
      error: stateError,
      availability,
      cap_gn: capGn,
      h100e,
      self_stake_wei: selfStakeWei,
      sponsored_stake_wei: sponsoredStakeWei,
      delegated_stake_wei: delegatedStakeWei,
      total_stake_wei: totalStakeWei,
      stake_flop: stakeFlop,
      balance_wei: balanceWei,
      balance_flop: balanceFlop,
      balance_updated_at: balanceUpdatedAt,
      total_rewards_wei: totalRewardsWei,
      rewards_flop: rewardsFlop,
      total_slashed_wei: totalSlashedWei,
      strikes,
      gpu_count: gpuCount,
      gpu_models_json: gpuModelsJson,
      version,
      min_version: minVersion,
      latest_version: latestVersion,
      upgrade_status: upgradeStatus,
      last_seen_at: lastSeenAt,
      last_job_at: lastJobAt,
      last_job_kind: lastJobKind,
      registered_block: registeredBlock,
      is_active: isActive === null ? null : isActive ? 1 : 0,
      blacklisted: blacklisted === null ? null : blacklisted ? 1 : 0,
      calibration_phase: calibrationPhase,
      lease_state: leaseState,
      calibration_expires_block: calibrationExpiresBlock,
      calibration_expires_at: calibrationExpiresAt,
      poui_rank: pouiRank,
      poui_total_weight: pouiTotalWeight,
      raw_json: JSON.stringify(miner.raw),
    };

    const lastSnapshotAt = this.repo.getLastSnapshotAt(address);
    const shouldSnapshot =
      force || lastSnapshotAt === null || now - lastSnapshotAt >= SNAPSHOT_MIN_INTERVAL_MS;

    const calibrationEvents = parseCalibrationEvents(miner.calibrationEvents);
    const stakingEvents = parseStakingEvents(miner.stakingActivity);

    this.repo.transaction(() => {
      this.repo.upsertState(state);
      if (shouldSnapshot) {
        this.repo.insertSnapshot({
          address,
          ts: now,
          online:
            availability === "online" ? true : availability === "offline" ? false : null,
          capGn,
          stakeFlop,
          balanceFlop,
          gpuCount,
          rewardsFlop,
        });
      }
      for (const event of calibrationEvents) {
        this.repo.insertMinerEvent({
          address,
          kind: "calibration",
          event: event.event,
          ts: event.ts,
          blockNumber: event.blockNumber,
          capGn: event.capGn,
          payloadJson: event.payloadJson,
        });
      }
      for (const event of stakingEvents) {
        this.repo.insertMinerEvent({
          address,
          kind: "staking",
          event: event.event,
          ts: event.ts,
          blockNumber: event.blockNumber,
          capGn: null,
          payloadJson: event.payloadJson,
        });
      }
    });

    this.nextAttemptAt.set(address, Date.now() + jitter(this.config.pollIntervalSeconds * 1000, 0.1));
    this.lastMinerSuccessAt = Date.now();
    this.lastError = null;
    this.recordSuccess();
    this.logger.debug(
      {
        address: label,
        availability: miner.availability,
        capGn: miner.capGn,
        gpuCount: miner.gpuCount,
        snapshot: shouldSnapshot,
      },
      "miner polled",
    );
  }

  private async handleMinerFailure(address: string, error: unknown): Promise<void> {
    const previous = this.repo.getState(address);
    const failCount = (previous?.fail_count ?? 0) + 1;
    let message = errorMessage(error);

    if (
      error instanceof UpstreamError &&
      (error.kind === "not_found" || error.kind === "api") &&
      failCount <= 3
    ) {
      try {
        const fallback = await this.fetchWithRetry(
          () => this.client.getMinerListRow(address),
          "miner-list-fallback",
          1,
        );
        const row = parseMinerListRow(fallback.data, address);
        if (row) {
          message = `${message}（列表接口仍可见，详情暂缺）`;
        } else {
          message = `${message}（列表接口也未返回该地址）`;
        }
      } catch {
        // The fallback is best-effort only.
      }
    }

    const availability = failCount >= 3 ? "unknown" : null;
    this.repo.markStateFailure(address, message, failCount, availability);
    const backoff = computeBackoffMs(failCount, { baseMs: 60_000, capMs: 30 * 60_000 });
    this.nextAttemptAt.set(address, Date.now() + backoff);
    this.consecutiveFailures += 1;
    this.lastError = message;

    const blocked =
      error instanceof UpstreamError &&
      (error.kind === "challenge" || error.status === 403 || error.status === 429);
    // A single 503 is common on the public explorer. Pause only after repeated
    // failures; a 403/429/challenge gets an immediate, longer pause.
    if (blocked) {
      this.openCircuit(15, error);
    } else if (this.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
      this.openCircuit(5, error);
    }

    this.logger.warn(
      { address: shortAddress(address, 5, 4), failCount, backoffMs: backoff, error: message },
      "miner poll failed",
    );
  }

  private openCircuit(minutes: number, error: unknown): void {
    const until = Date.now() + minutes * 60_000;
    if (this.circuitOpenUntil && this.circuitOpenUntil >= until) return;
    this.circuitOpenUntil = until;
    this.logger.error(
      { until: new Date(until).toISOString(), error: errorMessage(error) },
      "upstream circuit opened; pausing collection",
    );
  }

  private recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = null;
  }

  private async fetchWithRetry<T>(
    fn: () => Promise<T>,
    label: string,
    retries: number,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      await this.limiter.acquire();
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        const retryable =
          isRetryableError(error) ||
          (error instanceof UpstreamError && error.kind === "not_found" && attempt === 0);
        if (attempt < retries && retryable) {
          const wait =
            error instanceof UpstreamError && error.retryAfterMs
              ? Math.min(error.retryAfterMs, 60_000)
              : this.retryDelaysMs[attempt] ?? 0;
          this.logger.debug(
            { label, attempt: attempt + 1, waitMs: wait, error: errorMessage(error) },
            "retrying upstream request",
          );
          await sleep(wait);
          continue;
        }
        throw error;
      }
    }
    throw lastError;
  }

  private async pruneIfDue(): Promise<void> {
    const now = Date.now();
    if (now - this.lastPruneAt < 24 * 60 * 60 * 1000) return;
    this.lastPruneAt = now;
    try {
      const removedSnapshots = this.repo.pruneSnapshotsBefore(
        now - RETENTION_SNAPSHOT_DAYS * 24 * 60 * 60 * 1000,
      );
      const removedUpstream = this.repo.pruneUpstreamEventsBefore(
        now - RETENTION_UPSTREAM_DAYS * 24 * 60 * 60 * 1000,
      );
      const removedAudit = this.repo.pruneAuditBefore(
        now - RETENTION_AUDIT_DAYS * 24 * 60 * 60 * 1000,
      );
      if (removedSnapshots || removedUpstream || removedAudit) {
        this.logger.info(
          { removedSnapshots, removedUpstream, removedAudit },
          "pruned old history",
        );
      }
    } catch (error) {
      this.logger.warn({ error }, "history pruning failed");
    }
  }

  async refreshAll(): Promise<void> {
    for (const miner of this.repo.listMiners()) {
      this.nextAttemptAt.set(miner.address, 0);
    }
    this.nextNetworkAt = 0;
    this.nextCapacityAt = 0;
    this.nextReleasesAt = 0;
    await this.runTick();
  }

  async refreshOne(address: string): Promise<void> {
    this.nextAttemptAt.set(address, 0);
    await this.pollMiner(address, true);
  }

  getStatus(): CollectorStatus {
    const now = Date.now();
    const miners = this.repo.listMiners();
    let due = 0;
    for (const miner of miners) {
      if ((this.nextAttemptAt.get(miner.address) ?? 0) <= now) due += 1;
    }
    const recent = this.repo.recentUpstreamEvents(20);
    const requests: UpstreamRequestInfo[] = recent.map((event) => ({
      ts: event.ts,
      endpoint: event.endpoint,
      ok: event.ok === 1,
      status: event.status,
      error: event.error,
      cacheStatus: event.cache_status,
      sourceAgeSeconds: event.source_age_s,
      latencyMs: event.latency_ms,
    }));
    return {
      running: this.running,
      lastCycleAt: this.lastCycleAt,
      lastMinerSuccessAt: this.lastMinerSuccessAt,
      lastNetworkSuccessAt: this.lastNetworkSuccessAt,
      lastError: this.lastError,
      circuitOpenUntil: this.circuitOpenUntil,
      pollIntervalSeconds: this.config.pollIntervalSeconds,
      queueLength: due + this.inFlight.size,
      nextRunAt: this.nextRunAt,
      upstreamBaseUrl: this.config.upstreamBaseUrl,
      requestsLastHour: this.repo.countUpstreamSince(now - 3_600_000),
      recentRequests: requests,
    };
  }
}
