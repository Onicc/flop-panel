import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { shortAddress } from "../../shared/format";
import { isRangeKey } from "../../shared/ranges";
import type {
  MinerDetailResponse,
  MinerEvent,
  MinerRow,
  RangeKey,
  WorkSession,
} from "../../shared/types";
import { buildHistory, getUptimeMap } from "../history/aggregate";
import { decodeSs58 } from "../lib/ss58";
import { asArray, asNumber, asRecord, asString } from "../upstream/parse";
import { sendApiError } from "./guard";
import { toMinerRow } from "./helpers";
import type { RouteDeps } from "./types";

const createMinerSchema = z.object({
  address: z.string().min(1).max(80),
  label: z.string().max(40).optional(),
});

const updateMinerSchema = z
  .object({
    label: z.string().max(40).optional(),
    enabled: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "没有需要更新的字段" });

const refreshSchema = z.object({
  address: z.string().min(1).max(80).optional(),
});

function validateAddress(raw: string): { ok: true; address: string } | { ok: false; message: string } {
  const address = raw.trim();
  const result = decodeSs58(address);
  if (!result.valid) {
    return { ok: false, message: result.error ?? "无效的 SS58 地址" };
  }
  return { ok: true, address };
}

function parseRaw(rawJson: string | null): unknown | null {
  if (!rawJson) return null;
  try {
    return JSON.parse(rawJson) as unknown;
  } catch {
    return null;
  }
}

function mapEvents(rows: Array<Record<string, unknown>>): MinerEvent[] {
  return rows.map((row) => {
    let payload: unknown = null;
    if (typeof row.payload_json === "string") {
      try {
        payload = JSON.parse(row.payload_json) as unknown;
      } catch {
        payload = null;
      }
    }
    return {
      id: Number(row.id),
      address: String(row.address),
      kind: row.kind === "staking" ? "staking" : "calibration",
      event: String(row.event),
      ts: Number(row.ts),
      blockNumber: row.block_number === null || row.block_number === undefined ? null : Number(row.block_number),
      capGn: row.cap_gn === null || row.cap_gn === undefined ? null : Number(row.cap_gn),
      payload,
    };
  });
}

function parseWorkSessions(raw: unknown): {
  settled: number | null;
  committed: number | null;
  inFlight: number | null;
  recentSessions: WorkSession[];
} {
  const record = asRecord(raw);
  if (!record) {
    return { settled: null, committed: null, inFlight: null, recentSessions: [] };
  }
  const recentSessions = asArray(record.recentSessions)
    .slice(0, 20)
    .map((item) => {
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
    settled: asNumber(record.settled),
    committed: asNumber(record.committed),
    inFlight: asNumber(record.inFlight),
    recentSessions,
  };
}

export function registerMinerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const refreshCooldown = new Map<string, number>();

  app.get("/api/miners", async (req) => {
    const query = req.query as Record<string, string | undefined>;
    const includeDisabled = query.includeDisabled === "1" || query.includeDisabled === "true";
    const now = Date.now();
    const miners = deps.repo.listMiners(includeDisabled);
    const states = new Map(deps.repo.listStates().map((state) => [state.address, state]));
    const uptime = getUptimeMap(deps.repo, now - 24 * 60 * 60 * 1000, now);
    const rows: MinerRow[] = miners.map((miner) =>
      toMinerRow(miner, states.get(miner.address) ?? null, uptime.get(miner.address) ?? null),
    );
    return { miners: rows };
  });

  app.post("/api/miners", async (req, reply) => {
    const parsed = createMinerSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, "invalid_body", "请提供有效的矿机地址");
    }
    const checked = validateAddress(parsed.data.address);
    if (!checked.ok) {
      return sendApiError(reply, 400, "invalid_address", checked.message);
    }
    const existing = deps.repo.getMiner(checked.address);
    if (existing?.enabled === 1) {
      return sendApiError(reply, 409, "miner_exists", "该矿机已在面板中");
    }
    if (deps.repo.countMiners(true) >= deps.config.maxMiners) {
      return sendApiError(reply, 409, "miner_limit", `矿机数量已达上限 ${deps.config.maxMiners}`);
    }
    const label =
      parsed.data.label?.trim().slice(0, 40) || `矿机 ${shortAddress(checked.address, 6, 4)}`;
    deps.repo.insertMiner(checked.address, label);
    deps.repo.addAudit(existing ? "miner_enabled" : "miner_added", checked.address, req.ip);
    void deps.collector.refreshOne(checked.address).catch((error) => {
      deps.logger.warn({ address: checked.address, error }, "initial miner refresh failed");
    });
    const miner = deps.repo.getMiner(checked.address)!;
    const state = deps.repo.getState(checked.address);
    return reply.code(201).send({ miner: toMinerRow(miner, state, null) });
  });

  app.patch("/api/miners/:address", async (req, reply) => {
    const params = req.params as { address: string };
    const miner = deps.repo.getMiner(params.address);
    if (!miner) {
      return sendApiError(reply, 404, "miner_not_found", "矿机未配置");
    }
    const parsed = updateMinerSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, "invalid_body", "更新内容无效");
    }
    const label = parsed.data.label?.trim();
    if (label !== undefined && label.length === 0) {
      return sendApiError(reply, 400, "invalid_label", "备注名不能为空");
    }
    deps.repo.updateMiner(params.address, {
      label: label === undefined ? undefined : label.slice(0, 40),
      enabled: parsed.data.enabled,
      sortOrder: parsed.data.sortOrder,
    });
    deps.repo.addAudit("miner_updated", `${params.address} ${JSON.stringify(parsed.data)}`, req.ip);
    const updated = deps.repo.getMiner(params.address)!;
    const state = deps.repo.getState(params.address);
    return { miner: toMinerRow(updated, state, null) };
  });

  app.delete("/api/miners/:address", async (req, reply) => {
    const params = req.params as { address: string };
    const miner = deps.repo.getMiner(params.address);
    if (!miner) {
      return sendApiError(reply, 404, "miner_not_found", "矿机未配置");
    }
    deps.repo.disableMiner(params.address);
    deps.repo.addAudit("miner_removed", params.address, req.ip);
    return { ok: true };
  });

  app.post("/api/refresh", async (req, reply) => {
    const parsed = refreshSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendApiError(reply, 400, "invalid_body", "刷新参数无效");
    }
    const status = deps.collector.getStatus();
    if (!status.running) {
      return sendApiError(reply, 409, "collector_disabled", "采集器未启用");
    }
    const key = req.ip;
    const now = Date.now();
    const last = refreshCooldown.get(key) ?? 0;
    if (now - last < 60_000) {
      const retryAfter = Math.ceil((60_000 - (now - last)) / 1000);
      reply.header("retry-after", String(retryAfter));
      return sendApiError(reply, 429, "refresh_cooldown", `刷新过于频繁，请 ${retryAfter} 秒后再试`);
    }
    const address = parsed.data.address?.trim();
    if (address && !deps.repo.getMiner(address)) {
      return sendApiError(reply, 404, "miner_not_found", "矿机未配置");
    }
    refreshCooldown.set(key, now);
    if (refreshCooldown.size > 2000) refreshCooldown.clear();
    deps.repo.addAudit("manual_refresh", address ?? "all", req.ip);
    const task = address ? deps.collector.refreshOne(address) : deps.collector.refreshAll();
    void task.catch((error) => deps.logger.warn({ error, address }, "manual refresh failed"));
    return reply.code(202).send({ ok: true, queued: true });
  });

  app.get("/api/miners/:address", async (req, reply): Promise<MinerDetailResponse | undefined> => {
    const params = req.params as { address: string };
    const miner = deps.repo.getMiner(params.address);
    if (!miner) {
      return sendApiError(reply, 404, "miner_not_found", "矿机未配置");
    }
    const query = req.query as Record<string, string | undefined>;
    const range: RangeKey = isRangeKey(query.range) ? query.range : "7d";
    const now = Date.now();
    const state = deps.repo.getState(params.address);
    const uptime = getUptimeMap(deps.repo, now - 24 * 60 * 60 * 1000, now);
    const row = toMinerRow(miner, state, uptime.get(params.address) ?? null);
    const raw = parseRaw(state?.raw_json ?? null);
    const rawRecord = asRecord(raw);
    const work = parseWorkSessions(rawRecord?.work);
    const allMiners = deps.repo.listMiners(true);

    const history: MinerDetailResponse["history"] = {
      cap: buildHistory(deps.repo, allMiners, {
        range,
        metric: "cap",
        address: params.address,
        includeCalibration: true,
        now,
      }),
      online: buildHistory(deps.repo, allMiners, {
        range,
        metric: "online",
        address: params.address,
        includeCalibration: false,
        now,
      }),
      balance: buildHistory(deps.repo, allMiners, {
        range,
        metric: "balance",
        address: params.address,
        includeCalibration: false,
        now,
      }),
      stake: buildHistory(deps.repo, allMiners, {
        range,
        metric: "stake",
        address: params.address,
        includeCalibration: false,
        now,
      }),
    };

    return {
      miner: row,
      raw,
      events: mapEvents(deps.repo.listMinerEvents(params.address, 200)),
      history,
      work,
      sponsorPositions: asArray(rawRecord?.sponsorPositions),
      stakingActivity: asArray(rawRecord?.stakingActivity),
      calibrationEvents: asArray(asRecord(rawRecord?.calibrationReport)?.events),
      account: state
        ? {
            balanceWei: state.balance_wei,
            balanceFlop: state.balance_flop,
            nonce: null,
            txCount: null,
            createdAt: null,
          }
        : null,
      status: deps.collector.getStatus(),
    };
  });
}
