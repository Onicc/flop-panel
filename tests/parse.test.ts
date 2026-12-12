import { describe, expect, it } from "vitest";
import {
  parseAccount,
  parseCalibrationEvents,
  parseCapacity,
  parseMinerDetail,
  parseMinerListRow,
  parseReleases,
  parseStats,
} from "../src/server/upstream/parse";
import { fixture } from "./helpers";

const ADDRESS = "5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx";

describe("upstream parsing", () => {
  it("parses the full miner detail shape", () => {
    const raw = fixture<Record<string, unknown>>("miner-detail-full.json");
    const miner = parseMinerDetail(raw, ADDRESS);
    expect(miner.availability).toBe("online");
    expect(miner.capGn).toBe(1_084_822);
    expect(miner.h100e).toBeCloseTo(2.712055, 5);
    expect(miner.gpuCount).toBe(1);
    expect(miner.version).toBeTruthy();
    expect(miner.calibrationPhase).toBe("Active");
    expect(miner.calibrationExpiresBlock).toBe(1_818_280);
    expect(miner.calibrationEvents.length).toBeGreaterThan(0);
  });

  it("falls back to lastFinalizedCap on a partial response", () => {
    const raw = fixture<Record<string, unknown>>("miner-detail-partial.json");
    const miner = parseMinerDetail(raw, ADDRESS);
    expect(miner.capGn).toBe(1_084_822);
    expect(miner.calibrationPhase).toBeNull();
    expect(miner.leaseState).toBeNull();
    expect(miner.calibrationExpiresBlock).toBeTruthy();
  });

  it("returns null cap when both top-level and nested calibration are absent", () => {
    const raw = fixture<Record<string, unknown>>("miner-detail-full.json");
    const clone = JSON.parse(JSON.stringify(raw)) as Record<string, any>;
    delete clone.calibration.capGflopsPerSec;
    delete clone.calibration.empiricalCapGflopsPerSec;
    delete clone.calibration.lastFinalizedCap;
    clone.calibrationReport.events = [];
    const miner = parseMinerDetail(clone, ADDRESS);
    expect(miner.capGn).toBeNull();
    expect(miner.availability).toBe("online");
  });

  it("rejects an address mismatch", () => {
    const raw = fixture<Record<string, unknown>>("miner-detail-full.json");
    expect(() => parseMinerDetail(raw, "5CSpCD6FRBd22Xjre6EMhMocjiWEbRfVwW7YXGmZ7zq8ia6b")).toThrow();
  });

  it("parses account, stats, releases and capacity", () => {
    const account = parseAccount(fixture("account.json"), ADDRESS);
    expect(account.balanceWei).toMatch(/^\d+$/);
    expect(account.balanceFlop).toBeGreaterThan(0);

    const stats = parseStats(fixture("stats.json"));
    expect(stats.latestBlock).toBeGreaterThan(1_000_000);
    expect(stats.registeredMiners).toBeGreaterThan(1_000);

    const releases = parseReleases(fixture("releases.json"));
    expect(releases.minimum).toBeTruthy();
    expect(releases.latest).toBeTruthy();

    const capacity = parseCapacity(fixture("capacity.json"));
    expect(capacity.calibratedGn).toBe(586_115_273);
    expect(capacity.qualifiedMiners).toBe(10_795);
  });

  it("finds a miner in a list response and handles empty lists", () => {
    const list = fixture<Record<string, unknown>>("list.json");
    expect(parseMinerListRow(list, ADDRESS)).not.toBeNull();
    expect(parseMinerListRow(fixture("empty-list.json"), ADDRESS)).toBeNull();
  });

  it("extracts calibration events with timestamps", () => {
    const raw = fixture<Record<string, any>>("miner-detail-full.json");
    const events = parseCalibrationEvents(raw.calibrationReport.events);
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]!.ts).toBeGreaterThan(1_700_000_000_000);
    expect(events[0]!.capGn).toBeGreaterThan(0);
  });
});
