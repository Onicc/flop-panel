import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { isRangeKey, METRIC_LABELS } from "../../shared/ranges";
import type {
  HistoryResponse,
  MetricKey,
  OverviewResponse,
  RangeKey,
  StatusResponse,
} from "../../shared/types";
import {
  buildAggregateSeries,
  buildCalibrationSeries,
  buildCapByMinerSeries,
  buildHistory,
  buildNetworkShareSeries,
  getUptimeMap,
} from "../history/aggregate";
import { buildAlerts, buildNetworkInfo, buildSummary, toMinerRow } from "./helpers";
import { sendApiError } from "./guard";
import type { RouteDeps } from "./types";

const METRICS = new Set<MetricKey>(["cap", "online", "balance", "stake", "gpu_count", "rewards"]);

export function registerOverviewRoutes(app: FastifyInstance, deps: RouteDeps): void {
  app.get("/api/overview", async (req): Promise<OverviewResponse> => {
    const query = req.query as Record<string, string | undefined>;
    const range: RangeKey = isRangeKey(query.range) ? query.range : "24h";
    const now = Date.now();
    const miners = deps.repo.listMiners();
    const states = new Map(deps.repo.listStates().map((state) => [state.address, state]));
    const uptime = getUptimeMap(deps.repo, now - 24 * 60 * 60 * 1000, now);
    const rows = miners.map((miner) =>
      toMinerRow(miner, states.get(miner.address) ?? null, uptime.get(miner.address) ?? null),
    );
    const network = buildNetworkInfo(deps.repo);
    const summary = buildSummary(rows, network);
    const status = deps.collector.getStatus();
    const charts = {
      cap: buildAggregateSeries(deps.repo, miners, range, "cap", now),
      capByMiner: buildCapByMinerSeries(deps.repo, miners, range, now),
      online: buildAggregateSeries(deps.repo, miners, range, "online", now),
      balance: buildAggregateSeries(deps.repo, miners, range, "balance", now),
      stake: buildAggregateSeries(deps.repo, miners, range, "stake", now),
      calibration: buildCalibrationSeries(deps.repo, miners, range, now),
      networkShare: buildNetworkShareSeries(deps.repo, miners, range, now),
    };
    const alerts = buildAlerts(rows, status, deps.config.pollIntervalSeconds, now);
    return {
      generatedAt: now,
      range,
      summary,
      miners: rows,
      alerts,
      charts,
      status,
      network,
    };
  });

  app.get("/api/status", async (): Promise<StatusResponse> => {
    let dbSizeBytes = 0;
    if (deps.config.dbPath !== ":memory:") {
      try {
        dbSizeBytes = fs.statSync(deps.config.dbPath).size;
      } catch {
        dbSizeBytes = 0;
      }
    }
    return {
      status: deps.collector.getStatus(),
      counts: deps.repo.getCounts(),
      dbSizeBytes,
      uptimeSeconds: process.uptime(),
      version: deps.config.appVersion,
      nodeVersion: process.version,
      serverTime: Date.now(),
    };
  });

  app.get("/api/history", async (req, reply): Promise<HistoryResponse | undefined> => {
    const query = req.query as Record<string, string | undefined>;
    const range: RangeKey = isRangeKey(query.range) ? query.range : "7d";
    const metric: MetricKey = METRICS.has(query.metric as MetricKey)
      ? (query.metric as MetricKey)
      : "cap";
    const address = query.address?.trim();
    const includeCalibration =
      query.includeCalibration === undefined ||
      query.includeCalibration === "1" ||
      query.includeCalibration === "true";

    if (address && !deps.repo.getMiner(address)) {
      return sendApiError(reply, 404, "miner_not_found", "矿机未配置");
    }

    return buildHistory(deps.repo, deps.repo.listMiners(true), {
      range,
      metric,
      address: address || undefined,
      includeCalibration,
    });
  });

  app.get("/api/metrics", async () => ({ labels: METRIC_LABELS }));
}
