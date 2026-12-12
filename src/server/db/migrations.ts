import type { DatabaseSync } from "node:sqlite";

interface Migration {
  version: number;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS miners (
        address TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS miner_state (
        address TEXT PRIMARY KEY,
        last_good_at INTEGER,
        last_attempt_at INTEGER,
        fail_count INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        availability TEXT,
        cap_gn REAL,
        h100e REAL,
        self_stake_wei TEXT,
        sponsored_stake_wei TEXT,
        delegated_stake_wei TEXT,
        total_stake_wei TEXT,
        stake_flop REAL,
        balance_wei TEXT,
        balance_flop REAL,
        balance_updated_at INTEGER,
        total_rewards_wei TEXT,
        rewards_flop REAL,
        total_slashed_wei TEXT,
        strikes INTEGER,
        gpu_count INTEGER,
        gpu_models_json TEXT,
        version TEXT,
        min_version TEXT,
        latest_version TEXT,
        upgrade_status TEXT,
        last_seen_at INTEGER,
        last_job_at INTEGER,
        last_job_kind TEXT,
        registered_block INTEGER,
        is_active INTEGER,
        blacklisted INTEGER,
        calibration_phase TEXT,
        lease_state TEXT,
        calibration_expires_block INTEGER,
        calibration_expires_at INTEGER,
        poui_rank INTEGER,
        poui_total_weight TEXT,
        raw_json TEXT,
        updated_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        address TEXT NOT NULL,
        ts INTEGER NOT NULL,
        online INTEGER,
        cap_gn REAL,
        stake_flop REAL,
        balance_flop REAL,
        gpu_count INTEGER,
        rewards_flop REAL,
        UNIQUE(address, ts)
      );
      CREATE INDEX IF NOT EXISTS idx_snapshots_ts ON snapshots(ts);
      CREATE INDEX IF NOT EXISTS idx_snapshots_address_ts ON snapshots(address, ts);

      CREATE TABLE IF NOT EXISTS miner_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        address TEXT NOT NULL,
        kind TEXT NOT NULL,
        event TEXT NOT NULL,
        ts INTEGER NOT NULL,
        block_number INTEGER,
        cap_gn REAL,
        payload_json TEXT,
        UNIQUE(address, kind, event, block_number, ts)
      );
      CREATE INDEX IF NOT EXISTS idx_miner_events_address_ts ON miner_events(address, ts);
      CREATE INDEX IF NOT EXISTS idx_miner_events_kind_ts ON miner_events(kind, ts);

      CREATE TABLE IF NOT EXISTS network_snapshots (
        ts INTEGER PRIMARY KEY,
        calibrated_gn REAL,
        qualified_miners INTEGER,
        registered_miners INTEGER,
        active_validators INTEGER,
        latest_block INTEGER,
        avg_block_time_ms REAL,
        total_accounts INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS network_capacity (
        ts INTEGER PRIMARY KEY,
        calibrated_gn REAL,
        declared_h100e REAL,
        qualified_miners INTEGER,
        source_block INTEGER,
        source_time INTEGER
      );

      CREATE TABLE IF NOT EXISTS upstream_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        endpoint TEXT NOT NULL,
        ok INTEGER NOT NULL,
        status INTEGER,
        error TEXT,
        cache_status TEXT,
        source_age_s REAL,
        latency_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_upstream_events_ts ON upstream_events(ts);

      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        action TEXT NOT NULL,
        detail TEXT,
        ip TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_audit_log_ts ON audit_log(ts);

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
];

export function migrate(db: DatabaseSync): void {
  const row = db.prepare("PRAGMA user_version").get() as { user_version?: number } | undefined;
  let current = Number(row?.user_version ?? 0);
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.exec(`PRAGMA user_version = ${migration.version}`);
      db.exec("COMMIT");
      current = migration.version;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}
