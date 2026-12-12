import { UpstreamClient } from "../src/server/upstream/client";
import { parseAccount, parseCapacity, parseMinerDetail, parseStats } from "../src/server/upstream/parse";
import { shortAddress } from "../src/shared/format";

const addresses = process.argv.slice(2);
const targets =
  addresses.length > 0
    ? addresses
    : [
        "5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx",
        "5CSpCD6FRBd22Xjre6EMhMocjiWEbRfVwW7YXGmZ7zq8ia6b",
      ];

async function main(): Promise<void> {
  const client = new UpstreamClient({
    baseUrl: process.env.UPSTREAM_BASE_URL ?? "https://testnet.flopscan.io",
    userAgent: "FlopMinerPanel-Smoke/1.0 (low-frequency diagnostic)",
    timeoutMs: 20_000,
  });

  const stats = await client.getStats();
  console.log("stats:", parseStats(stats.data), {
    cache: stats.cacheStatus,
    sourceAge: stats.sourceAgeSeconds,
  });

  const capacity = await client.getMiningCapacity();
  console.log("capacity:", parseCapacity(capacity.data), {
    cache: capacity.cacheStatus,
    sourceAge: capacity.sourceAgeSeconds,
  });

  for (const address of targets) {
    console.log(`\n--- ${shortAddress(address)}`);
    try {
      const detail = await client.getMiner(address);
      const miner = parseMinerDetail(detail.data, address);
      console.log({
        availability: miner.availability,
        capGn: miner.capGn,
        h100e: miner.h100e,
        gpus: miner.gpuModels,
        version: miner.version,
        stakeFlop: miner.stakeFlop,
        lastJobAt: miner.lastJobAt,
        calibrationEvents: miner.calibrationEvents.length,
        cache: detail.cacheStatus,
        sourceAge: detail.sourceAgeSeconds,
      });
    } catch (error) {
      console.log("detail failed:", error instanceof Error ? error.message : error);
    }
    try {
      const account = await client.getAccount(address);
      console.log("account:", parseAccount(account.data, address));
    } catch (error) {
      console.log("account failed:", error instanceof Error ? error.message : error);
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
