import type { DatabaseSync, StatementSync } from "node:sqlite";

export type SqlValue = string | number | null;

export interface MinerConfigRow {
  address: string;
  label: string;
  enabled: number;
  sort_order: number;
  created_at: number;
}

export interface MinerStateRow {
  address: string;
  last_good_at: number | null;
  last_attempt_at: number | null;
  fail_count: number;
  error: string | null;
  availability: string | null;
  cap_gn: number | null;
  h100e: number | null;
  self_stake_wei: string | null;
  sponsored_stake_wei: string | null;
  delegated_stake_wei: string | null;
  total_stake_wei: string | null;
  stake_flop: number | null;
  balance_wei: string | null;
  balance_flop: number | null;
  balance_updated_at: number | null;
  total_rewards_wei: string | null;
  rewards_flop: number | null;
  total_slashed_wei: string | null;
  strikes: number | null;
  gpu_count: number | null;
  gpu_models_json: string | null;
  version: string | null;
  min_version: string | null;
  latest_version: string | null;
  upgrade_status: string | null;
  last_seen_at: number | null;
  last_job_at: number | null;
  last_job_kind: string | null;
  registered_block: number | null;
  is_active: number | null;
  blacklisted: number | null;
  calibration_phase: string | null;
  lease_state: string | null;
  calibration_expires_block: number | null;
  calibration_expires_at: number | null;
  poui_rank: number | null;
  poui_total_weight: string | null;
  raw_json: string | null;
  updated_at: number | null;
}

export interface BucketedSnapshotRow {
  address: string;
  bucket: number;
  online: number | null;
  cap_gn: number | null;
  stake_flop: number | null;
  balance_flop: number | null;
  gpu_count: number | null;
  rewards_flop: number | null;
}

export interface SnapshotCoverageRow {
  min_ts: number | null;
  max_ts: number | null;
  count: number;
}

export interface UptimeRow {
  address: string;
  uptime: number | null;
  samples: number;
}

export interface NetworkSnapshotRow {
  ts: number;
  calibrated_gn: number | null;
  qualified_miners: number | null;
  registered_miners: number | null;
  active_validators: number | null;
  latest_block: number | null;
  avg_block_time_ms: number | null;
  total_accounts: number | null;
  created_at: number;
}

export interface NetworkCapacityRow {
  ts: number;
  calibrated_gn: number | null;
  declared_h100e: number | null;
  qualified_miners: number | null;
  source_block: number | null;
  source_time: number | null;
}

export interface NetworkBucketRow {
  bucket: number;
  calibrated_gn: number | null;
}

export interface UpstreamEventRow {
  id: number;
  ts: number;
  endpoint: string;
  ok: number;
  status: number | null;
  error: string | null;
  cache_status: string | null;
  source_age_s: number | null;
  latency_ms: number;
}

export class Repository {
  private readonly statements = new Map<string, StatementSync>();

  constructor(readonly db: DatabaseSync) {}

  private prep(sql: string): StatementSync {
    const cached = this.statements.get(sql);
    if (cached) return cached;
    const statement = this.db.prepare(sql);
    this.statements.set(sql, statement);
    return statement;
  }

  private upsert(table: string, key: string, data: Record<string, SqlValue>): void {
    const columns = Object.keys(data);
    if (columns.length === 0) throw new Error("upsert requires at least one column");
    const placeholders = columns.map(() => "?").join(", ");
    const updates = columns
      .filter((column) => column !== key)
      .map((column) => `${column} = excluded.${column}`)
      .join(", ");
    const sql = `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})
      ON CONFLICT(${key}) DO UPDATE SET ${updates}`;
    this.prep(sql).run(...columns.map((column) => data[column] ?? null));
  }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  listMiners(includeDisabled = false): MinerConfigRow[] {
    return this.prep(
      `SELECT address, label, enabled, sort_order, created_at FROM miners
       WHERE (? = 1 OR enabled = 1) ORDER BY sort_order ASC, created_at ASC`,
    ).all(includeDisabled ? 1 : 0) as unknown as MinerConfigRow[];
  }

  getMiner(address: string): MinerConfigRow | null {
    return (
      (this.prep(
        `SELECT address, label, enabled, sort_order, created_at FROM miners WHERE address = ?`,
      ).get(address) as unknown as MinerConfigRow | undefined) ?? null
    );
  }

  countMiners(includeDisabled = true): number {
    const row = this.prep(
      `SELECT COUNT(*) AS count FROM miners${includeDisabled ? "" : " WHERE enabled = 1"}`,
    ).get() as { count: number };
    return Number(row.count);
  }

  insertMiner(address: string, label: string, sortOrder = 0): void {
    this.prep(
      `INSERT INTO miners (address, label, enabled, sort_order, created_at)
       VALUES (?, ?, 1, ?, ?)
       ON CONFLICT(address) DO UPDATE SET label = excluded.label, enabled = 1`,
    ).run(address, label, sortOrder, Date.now());
  }

  updateMiner(
    address: string,
    fields: { label?: string; enabled?: boolean; sortOrder?: number },
  ): boolean {
    const assignments: string[] = [];
    const values: SqlValue[] = [];
    if (fields.label !== undefined) {
      assignments.push("label = ?");
      values.push(fields.label);
    }
    if (fields.enabled !== undefined) {
      assignments.push("enabled = ?");
      values.push(fields.enabled ? 1 : 0);
    }
    if (fields.sortOrder !== undefined) {
      assignments.push("sort_order = ?");
      values.push(fields.sortOrder);
    }
    if (assignments.length === 0) return false;
    values.push(address);
    const result = this.prep(
      `UPDATE miners SET ${assignments.join(", ")} WHERE address = ?`,
    ).run(...values);
    return Number(result.changes) > 0;
  }

  disableMiner(address: string): void {
    this.prep(`UPDATE miners SET enabled = 0 WHERE address = ?`).run(address);
  }

  listStates(): MinerStateRow[] {
    return this.prep(`SELECT * FROM miner_state`).all() as unknown as MinerStateRow[];
  }

  getState(address: string): MinerStateRow | null {
    return (
      (this.prep(`SELECT * FROM miner_state WHERE address = ?`).get(address) as unknown as
        | MinerStateRow
        | undefined) ?? null
    );
  }

  upsertState(state: Record<string, SqlValue>): void {
    if (!state.address) throw new Error("miner state requires address");
    state.updated_at = Date.now();
    this.upsert("miner_state", "address", state);
  }

  updateState(address: string, fields: Record<string, SqlValue>): void {
    const columns = Object.keys(fields);
    if (columns.length === 0) return;
    const assignments = columns.map((column) => `${column} = ?`).join(", ");
    const values = columns.map((column) => fields[column] ?? null);
    values.push(Date.now());
    values.push(address);
    this.prep(
      `UPDATE miner_state SET ${assignments}, updated_at = ? WHERE address = ?`,
    ).run(...values);
  }

  markStateFailure(
    address: string,
    error: string,
    failCount: number,
    availability: string | null = null,
  ): void {
    this.prep(
      `INSERT INTO miner_state (address, last_attempt_at, fail_count, error, availability, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(address) DO UPDATE SET
         last_attempt_at = excluded.last_attempt_at,
         fail_count = excluded.fail_count,
         error = excluded.error,
         availability = CASE WHEN excluded.availability IS NOT NULL
           THEN excluded.availability ELSE miner_state.availability END,
         updated_at = excluded.updated_at`,
    ).run(address, Date.now(), failCount, error, availability, Date.now());
  }

  insertSnapshot(snapshot: {
    address: string;
    ts: number;
    online: boolean | null;
    capGn: number | null;
    stakeFlop: number | null;
    balanceFlop: number | null;
    gpuCount: number | null;
    rewardsFlop: number | null;
  }): void {
    this.prep(
      `INSERT OR IGNORE INTO snapshots
       (address, ts, online, cap_gn, stake_flop, balance_flop, gpu_count, rewards_flop)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      snapshot.address,
      snapshot.ts,
      snapshot.online === null ? null : snapshot.online ? 1 : 0,
      snapshot.capGn,
      snapshot.stakeFlop,
      snapshot.balanceFlop,
      snapshot.gpuCount,
      snapshot.rewardsFlop,
    );
  }

  getLastSnapshotAt(address: string): number | null {
    const row = this.prep(`SELECT MAX(ts) AS ts FROM snapshots WHERE address = ?`).get(address) as {
      ts: number | null;
    };
    return row?.ts ?? null;
  }

  insertMinerEvent(event: {
    address: string;
    kind: string;
    event: string;
    ts: number;
    blockNumber: number | null;
    capGn: number | null;
    payloadJson: string | null;
  }): boolean {
    const result = this.prep(
      `INSERT OR IGNORE INTO miner_events
       (address, kind, event, ts, block_number, cap_gn, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      event.address,
      event.kind,
      event.event,
      event.ts,
      event.blockNumber,
      event.capGn,
      event.payloadJson,
    );
    return Number(result.changes) > 0;
  }

  listMinerEvents(address: string, limit = 200): Array<Record<string, unknown>> {
    return this.prep(
      `SELECT id, address, kind, event, ts, block_number, cap_gn, payload_json
       FROM miner_events WHERE address = ? ORDER BY ts DESC LIMIT ?`,
    ).all(address, limit) as unknown as Array<Record<string, unknown>>;
  }

  listCalibrationEventsUpTo(ts: number): Array<Record<string, unknown>> {
    return this.prep(
      `SELECT id, address, kind, event, ts, block_number, cap_gn
       FROM miner_events WHERE kind = 'calibration' AND ts <= ?
       ORDER BY address ASC, ts ASC LIMIT 20000`,
    ).all(ts) as unknown as Array<Record<string, unknown>>;
  }

  getLastCalibrationEvent(address: string, beforeTs: number): Record<string, unknown> | null {
    return (
      (this.prep(
        `SELECT id, address, kind, event, ts, block_number, cap_gn
         FROM miner_events WHERE address = ? AND kind = 'calibration' AND ts <= ?
         ORDER BY ts DESC LIMIT 1`,
      ).get(address, beforeTs) as unknown as Record<string, unknown> | undefined) ?? null
    );
  }

  getCalibrationEventsBetween(address: string, from: number, to: number): Array<Record<string, unknown>> {
    return this.prep(
      `SELECT id, address, kind, event, ts, block_number, cap_gn
       FROM miner_events WHERE address = ? AND kind = 'calibration' AND ts > ? AND ts <= ?
       ORDER BY ts ASC`,
    ).all(address, from, to) as unknown as Array<Record<string, unknown>>;
  }

  upsertNetworkSnapshot(row: {
    ts: number;
    calibratedGn: number | null;
    qualifiedMiners: number | null;
    registeredMiners: number | null;
    activeValidators: number | null;
    latestBlock: number | null;
    avgBlockTimeMs: number | null;
    totalAccounts: number | null;
  }): void {
    this.prep(
      `INSERT INTO network_snapshots
       (ts, calibrated_gn, qualified_miners, registered_miners, active_validators,
        latest_block, avg_block_time_ms, total_accounts, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(ts) DO NOTHING`,
    ).run(
      row.ts,
      row.calibratedGn,
      row.qualifiedMiners,
      row.registeredMiners,
      row.activeValidators,
      row.latestBlock,
      row.avgBlockTimeMs,
      row.totalAccounts,
      Date.now(),
    );
  }

  latestNetworkSnapshot(): NetworkSnapshotRow | null {
    return (
      (this.prep(`SELECT * FROM network_snapshots ORDER BY ts DESC LIMIT 1`).get() as unknown as
        | NetworkSnapshotRow
        | undefined) ?? null
    );
  }

  upsertNetworkCapacity(row: {
    ts: number;
    calibratedGn: number | null;
    declaredH100e: number | null;
    qualifiedMiners: number | null;
    sourceBlock: number | null;
    sourceTime: number | null;
  }): void {
    this.prep(
      `INSERT INTO network_capacity
       (ts, calibrated_gn, declared_h100e, qualified_miners, source_block, source_time)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(ts) DO UPDATE SET
         calibrated_gn = excluded.calibrated_gn,
         declared_h100e = excluded.declared_h100e,
         qualified_miners = excluded.qualified_miners,
         source_block = excluded.source_block,
         source_time = excluded.source_time`,
    ).run(
      row.ts,
      row.calibratedGn,
      row.declaredH100e,
      row.qualifiedMiners,
      row.sourceBlock,
      row.sourceTime,
    );
  }

  getBucketedNetworkSnapshots(from: number, to: number, bucketMs: number): NetworkBucketRow[] {
    return this.prep(
      `WITH ranked AS (
         SELECT CAST(ts / ? AS INTEGER) * ? AS bucket, ts, calibrated_gn,
                ROW_NUMBER() OVER (
                  PARTITION BY CAST(ts / ? AS INTEGER) ORDER BY ts DESC
                ) AS rn
         FROM network_snapshots WHERE ts >= ? AND ts <= ?
       )
       SELECT bucket, calibrated_gn FROM ranked WHERE rn = 1 ORDER BY bucket ASC`,
    ).all(bucketMs, bucketMs, bucketMs, from, to) as unknown as NetworkBucketRow[];
  }

  getBucketedNetworkCapacity(from: number, to: number, bucketMs: number): NetworkBucketRow[] {
    return this.prep(
      `WITH ranked AS (
         SELECT CAST(ts / ? AS INTEGER) * ? AS bucket, ts, calibrated_gn,
                ROW_NUMBER() OVER (
                  PARTITION BY CAST(ts / ? AS INTEGER) ORDER BY ts DESC
                ) AS rn
         FROM network_capacity WHERE ts >= ? AND ts <= ?
       )
       SELECT bucket, calibrated_gn FROM ranked WHERE rn = 1 ORDER BY bucket ASC`,
    ).all(bucketMs, bucketMs, bucketMs, from, to) as unknown as NetworkBucketRow[];
  }

  latestNetworkCapacity(): NetworkCapacityRow | null {
    return (
      (this.prep(`SELECT * FROM network_capacity ORDER BY ts DESC LIMIT 1`).get() as unknown as
        | NetworkCapacityRow
        | undefined) ?? null
    );
  }

  insertUpstreamEvent(event: {
    ts: number;
    endpoint: string;
    ok: boolean;
    status: number | null;
    error: string | null;
    cacheStatus: string | null;
    sourceAgeSeconds: number | null;
    latencyMs: number;
  }): void {
    this.prep(
      `INSERT INTO upstream_events
       (ts, endpoint, ok, status, error, cache_status, source_age_s, latency_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      event.ts,
      event.endpoint,
      event.ok ? 1 : 0,
      event.status,
      event.error,
      event.cacheStatus,
      event.sourceAgeSeconds,
      event.latencyMs,
    );
  }

  recentUpstreamEvents(limit = 20): UpstreamEventRow[] {
    return this.prep(
      `SELECT id, ts, endpoint, ok, status, error, cache_status, source_age_s, latency_ms
       FROM upstream_events ORDER BY ts DESC LIMIT ?`,
    ).all(limit) as unknown as UpstreamEventRow[];
  }

  countUpstreamSince(ts: number): number {
    const row = this.prep(
      `SELECT COUNT(*) AS count FROM upstream_events WHERE ts >= ?`,
    ).get(ts) as { count: number };
    return Number(row.count);
  }

  addAudit(action: string, detail: string | null, ip: string | null): void {
    this.prep(`INSERT INTO audit_log (ts, action, detail, ip) VALUES (?, ?, ?, ?)`).run(
      Date.now(),
      action,
      detail,
      ip,
    );
  }

  getMeta(key: string): string | null {
    const row = this.prep(`SELECT value FROM meta WHERE key = ?`).get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.prep(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(key, value);
  }

  getCounts(): { miners: number; states: number; snapshots: number; events: number; upstreamEvents: number } {
    const one = (sql: string): number => {
      const row = this.prep(sql).get() as { count: number };
      return Number(row.count);
    };
    return {
      miners: one(`SELECT COUNT(*) AS count FROM miners`),
      states: one(`SELECT COUNT(*) AS count FROM miner_state`),
      snapshots: one(`SELECT COUNT(*) AS count FROM snapshots`),
      events: one(`SELECT COUNT(*) AS count FROM miner_events`),
      upstreamEvents: one(`SELECT COUNT(*) AS count FROM upstream_events`),
    };
  }

  getSnapshotCoverage(from: number, to: number, address?: string): SnapshotCoverageRow {
    if (address) {
      return this.prep(
        `SELECT MIN(ts) AS min_ts, MAX(ts) AS max_ts, COUNT(*) AS count
         FROM snapshots WHERE ts >= ? AND ts <= ? AND address = ?`,
      ).get(from, to, address) as unknown as SnapshotCoverageRow;
    }
    return this.prep(
      `SELECT MIN(ts) AS min_ts, MAX(ts) AS max_ts, COUNT(*) AS count
       FROM snapshots WHERE ts >= ? AND ts <= ?`,
    ).get(from, to) as unknown as SnapshotCoverageRow;
  }

  getBucketedSnapshots(from: number, to: number, bucketMs: number): BucketedSnapshotRow[] {
    return this.prep(
      `WITH ranked AS (
         SELECT address,
                CAST(ts / ? AS INTEGER) * ? AS bucket,
                ts, online, cap_gn, stake_flop, balance_flop, gpu_count, rewards_flop,
                ROW_NUMBER() OVER (
                  PARTITION BY address, CAST(ts / ? AS INTEGER) ORDER BY ts DESC
                ) AS rn
         FROM snapshots WHERE ts >= ? AND ts <= ?
       )
       SELECT address, bucket, online, cap_gn, stake_flop, balance_flop, gpu_count, rewards_flop
       FROM ranked WHERE rn = 1 ORDER BY bucket ASC, address ASC`,
    ).all(bucketMs, bucketMs, bucketMs, from, to) as unknown as BucketedSnapshotRow[];
  }

  getUptime(from: number, to: number): UptimeRow[] {
    return this.prep(
      `SELECT address, AVG(online) AS uptime, COUNT(*) AS samples
       FROM snapshots WHERE ts >= ? AND ts <= ? AND online IS NOT NULL
       GROUP BY address`,
    ).all(from, to) as unknown as UptimeRow[];
  }

  pruneSnapshotsBefore(cutoff: number): number {
    const result = this.prep(`DELETE FROM snapshots WHERE ts < ?`).run(cutoff);
    return Number(result.changes);
  }

  pruneUpstreamEventsBefore(cutoff: number): number {
    const result = this.prep(`DELETE FROM upstream_events WHERE ts < ?`).run(cutoff);
    return Number(result.changes);
  }

  pruneAuditBefore(cutoff: number): number {
    const result = this.prep(`DELETE FROM audit_log WHERE ts < ?`).run(cutoff);
    return Number(result.changes);
  }
}
