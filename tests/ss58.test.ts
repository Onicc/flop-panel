import { describe, expect, it } from "vitest";
import { decodeSs58 } from "../src/server/lib/ss58";

const VALID = "5EcftwcUExTmYBB7F7JF2tqiTXhaxmcq6HKogjMRd42S5cvx";

describe("SS58 validation", () => {
  it("accepts a valid testnet address", () => {
    const result = decodeSs58(VALID);
    expect(result.valid).toBe(true);
    expect(result.prefix).toBe(42);
    expect(result.error).toBeNull();
  });

  it("rejects a modified checksum", () => {
    const modified = `${VALID.slice(0, -1)}y`;
    const result = decodeSs58(modified);
    expect(result.valid).toBe(false);
    expect(result.error).toContain("校验和");
  });

  it("rejects invalid base58 characters", () => {
    const result = decodeSs58(`${VALID.slice(0, -1)}0`);
    expect(result.valid).toBe(false);
  });

  it("rejects empty and short input", () => {
    expect(decodeSs58("").valid).toBe(false);
    expect(decodeSs58("5abc").valid).toBe(false);
  });
});
