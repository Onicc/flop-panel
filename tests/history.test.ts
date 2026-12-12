import { describe, expect, it } from "vitest";
import {
  buildAggregateSeries,
  buildCalibrationSeries,
  buildCapByMinerSeries,
  buildHistory,
  buildNetworkShareSeries,
  getUptimeMap,
} from "../src/server/history/aggregate";
import { createTestRepo } from "./helpers";

const A = "5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx";
const B = "5CSpCD6FRBd22Xjre6EMhMocjiWEbRfVwW7YXGmZ7zq8ia6b";

describe("history aggregation", () => {
  it("aggregates capacity, online count, uptime and calibration backfill", () => {
    const { db, repo } = createTestRepo();
    const now = 1_800_000_000_000;
    repo.insertMiner(A, "A");
    repo.insertMiner(B, "B");
    const base = [
      { t: now - 3 * 3_600_000, aCap: 100, bCap: 50, aOnline: true, bOnline: true },
      { t: now - 2 * 3_600_000, aCap: 200, bCap: 50, aOnline: true, bOnline: true },
      { t: now - 3_600_000, aCap: 300, bCap: 50, aOnline: false, bOnline: true },
    ];
    for (const item of base) {
      repo.insertSnapshot({
        address: A,
        ts: item.t,
        online: item.aOnline,
        capGn: item.aCap,
        stakeFlop: 10,
        balanceFlop: 100,
        gpuCount: 1,
        rewardsFlop: 0,
      });
      repo.insertSnapshot({
        address: B,
        ts: item.t,
        online: item.bOnline,
        capGn: item.bCap,
        stakeFlop: 20,
        balanceFlop: 200,
        gpuCount: 2,
        rewardsFlop: 0,
      });
    }

    const miners = repo.listMiners();
    const cap = buildAggregateSeries(repo, miners, "24h", "cap", now);
    expect(cap).toHaveLength(1);
    expect(cap[0]!.points.map((point) => point.value)).toEqual([150, 250, 350]);

    const online = buildAggregateSeries(repo, miners, "24h", "online", now);
    expect(online).toHaveLength(1);
    expect(online[0]!.points.map((point) => point.value)).toEqual([2, 2, 1]);

    const uptime = getUptimeMap(repo, now - 86_400_000, now);
    expect(uptime.get(A)).toBeCloseTo(2 / 3, 5);
    expect(uptime.get(B)).toBe(1);

    // One old event before the range and one inside it.
    repo.insertMinerEvent({
      address: A,
      kind: "calibration",
      event: "old",
      ts: now - 30 * 3_600_000,
      blockNumber: 1,
      capGn: 80,
      payloadJson: "{}",
    });
    repo.insertMinerEvent({
      address: B,
      kind: "calibration",
      event: "old",
      ts: now - 30 * 3_600_000,
      blockNumber: 1,
      capGn: 40,
      payloadJson: "{}",
    });
    repo.insertMinerEvent({
      address: A,
      kind: "calibration",
      event: "new",
      ts: now - 4 * 3_600_000,
      blockNumber: 2,
      capGn: 100,
      payloadJson: "{}",
    });
    repo.insertMinerEvent({
      address: B,
      kind: "calibration",
      event: "new",
      ts: now - 4 * 3_600_000,
      blockNumber: 2,
      capGn: 50,
      payloadJson: "{}",
    });

    const calibration = buildCalibrationSeries(repo, miners, "24h", now);
    expect(calibration).toHaveLength(1);
    const points = calibration[0]!.points;
    expect(points[0]!.value).toBe(120);
    expect(points[points.length - 1]!.value).toBe(150);

    const byMiner = buildCapByMinerSeries(repo, miners, "24h", now);
    expect(byMiner).toHaveLength(2);
    expect(byMiner.find((item) => item.key.startsWith(A))!.points.map((point) => point.value)).toEqual([
      100, 200, 300,
    ]);

    for (const item of base) {
      repo.upsertNetworkSnapshot({
        ts: item.t,
        calibratedGn: 1000,
        qualifiedMiners: 2,
        registeredMiners: 2,
        activeValidators: 10,
        latestBlock: 100,
        avgBlockTimeMs: 2000,
        totalAccounts: 100,
      });
    }
    const networkShare = buildNetworkShareSeries(repo, miners, "24h", now);
    expect(networkShare).toHaveLength(1);
    expect(networkShare[0]!.points.map((point) => point.value)).toEqual([0.15, 0.25, 0.35]);

    const history = buildHistory(repo, miners, {
      range: "24h",
      metric: "cap",
      address: A,
      includeCalibration: true,
      now,
    });
    expect(history.coverage.liveCount).toBe(3);
    expect(history.coverage.bucketMs).toBe(5 * 60_000);
    expect(history.series.filter((item) => item.kind === "live")).toHaveLength(1);
    expect(history.series.filter((item) => item.kind === "calibration")).toHaveLength(1);

    // A late, partial bucket (only A reported) must forward-fill B's last known
    // stake/balance/capacity instead of showing a fake drop.
    repo.insertSnapshot({
      address: A,
      ts: now,
      online: true,
      capGn: 400,
      stakeFlop: 10,
      balanceFlop: 100,
      gpuCount: 1,
      rewardsFlop: 0,
    });
    const capFilled = buildAggregateSeries(repo, miners, "24h", "cap", now);
    expect(capFilled[0]!.points.at(-1)!.value).toBe(450);
    const balanceFilled = buildAggregateSeries(repo, miners, "24h", "balance", now);
    expect(balanceFilled[0]!.points.at(-1)!.value).toBe(300);
    const onlineFilled = buildAggregateSeries(repo, miners, "24h", "online", now);
    // Online is only forward-filled for 15 minutes; B's last report is 1 hour old.
    expect(onlineFilled[0]!.points.at(-1)!.value).toBe(1);

    db.close();
  });
});
