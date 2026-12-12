import crypto from "node:crypto";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const SS58_PREFIX = Buffer.from("SS58PRE", "ascii");
const TESTNET_PREFIX = 42;

export interface Ss58Result {
  valid: boolean;
  prefix: number | null;
  publicKey: string | null;
  error: string | null;
}

export function decodeBase58(input: string): Buffer {
  if (!input) throw new Error("empty address");
  let leadingZeros = 0;
  while (leadingZeros < input.length && input[leadingZeros] === "1") leadingZeros += 1;
  let value = 0n;
  for (const char of input) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error("invalid base58 character");
    value = value * 58n + BigInt(index);
  }
  const bytes: number[] = [];
  while (value > 0n) {
    bytes.push(Number(value & 0xffn));
    value >>= 8n;
  }
  bytes.reverse();
  return Buffer.concat([Buffer.alloc(leadingZeros), Buffer.from(bytes)]);
}

export function ss58Checksum(payload: Buffer): Buffer {
  const hash = crypto
    .createHash("blake2b512")
    .update(SS58_PREFIX)
    .update(payload)
    .digest();
  return hash.subarray(0, 2);
}

export function decodeSs58(address: string): Ss58Result {
  const trimmed = address.trim();
  if (!trimmed) {
    return { valid: false, prefix: null, publicKey: null, error: "地址为空" };
  }
  if (trimmed.length < 47 || trimmed.length > 49) {
    return { valid: false, prefix: null, publicKey: null, error: "地址长度不符合 SS58 格式" };
  }
  let data: Buffer;
  try {
    data = decodeBase58(trimmed);
  } catch {
    return { valid: false, prefix: null, publicKey: null, error: "地址包含非法 base58 字符" };
  }

  let prefix: number;
  let publicKey: Buffer;
  let checksum: Buffer;
  if (data.length === 35 && data[0] < 64) {
    prefix = data[0];
    publicKey = data.subarray(1, 33);
    checksum = data.subarray(33, 35);
  } else if (data.length === 36) {
    prefix = ((data[0] & 0x3f) << 8) | data[1];
    publicKey = data.subarray(2, 34);
    checksum = data.subarray(34, 36);
  } else {
    return { valid: false, prefix: null, publicKey: null, error: "SS58 数据长度无效" };
  }

  const payloadForChecksum =
    data.length === 36
      ? Buffer.concat([data.subarray(0, 2), publicKey])
      : Buffer.concat([data.subarray(0, 1), publicKey]);
  const expected = ss58Checksum(payloadForChecksum);
  const checksumOk = crypto.timingSafeEqual(checksum, expected);

  if (!checksumOk) {
    return { valid: false, prefix, publicKey: null, error: "SS58 校验和无效" };
  }
  if (prefix !== TESTNET_PREFIX) {
    return {
      valid: false,
      prefix,
      publicKey: publicKey.toString("hex"),
      error: `当前仅支持 Testnet SS58 前缀 42，收到 ${prefix}`,
    };
  }
  return { valid: true, prefix, publicKey: publicKey.toString("hex"), error: null };
}

export function isValidTestnetAddress(address: string): boolean {
  return decodeSs58(address).valid;
}
