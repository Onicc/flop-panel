import { describe, expect, it } from "vitest";
import {
  formatFlop,
  formatFlopCompact,
  formatPercent,
  formatRelative,
  h100eFromGn,
  shortAddress,
  weiToFlopNumber,
} from "../src/shared/format";

describe("format helpers", () => {
  it("formats 18-decimal FLOP amounts without precision loss", () => {
    expect(formatFlop("39742224999295704112000", 4)).toBe("39,742.2249");
    expect(formatFlop("0", 2)).toBe("0");
    expect(formatFlop(null)).toBe("—");
  });

  it("converts wei to a chart-friendly number", () => {
    expect(weiToFlopNumber("39742224999295704112000")).toBeCloseTo(39742.224999, 5);
    expect(weiToFlopNumber("bad")).toBeNull();
  });

  it("derives H100e using the explorer reference", () => {
    expect(h100eFromGn(1_084_822)).toBeCloseTo(2.712055, 6);
    expect(h100eFromGn(null)).toBeNull();
  });

  it("formats compact and relative values", () => {
    expect(formatFlopCompact(189230)).toBe("189.23K");
    expect(formatPercent(0.6)).toBe("60.0%");
    const now = 1_800_000_000_000;
    expect(formatRelative(now - 30_000, now)).toBe("刚刚");
    expect(formatRelative(now - 5 * 60_000, now)).toBe("5 分钟前");
  });

  it("shortens addresses", () => {
    expect(shortAddress("5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx", 6, 6)).toBe(
      "5Ecftw…2S5cvx",
    );
  });
});
