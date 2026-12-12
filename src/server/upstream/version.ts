import type { UpgradeStatus } from "../../shared/types";

export function parseVersion(value: string | null | undefined): number[] | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^v/i, "").split("-")[0];
  if (!cleaned) return null;
  const parts = cleaned.split(".").map((part) => Number(part));
  if (parts.length === 0 || parts.some((part) => !Number.isFinite(part))) return null;
  return parts;
}

export function compareVersions(a: string | null | undefined, b: string | null | undefined): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l > r) return 1;
    if (l < r) return -1;
  }
  return 0;
}

export function computeUpgradeStatus(
  version: string | null | undefined,
  minimum: string | null | undefined,
  latest: string | null | undefined,
): UpgradeStatus {
  if (!version) return "unknown";
  if (minimum) {
    const cmpMin = compareVersions(version, minimum);
    if (cmpMin !== null && cmpMin < 0) return "required";
  }
  if (latest) {
    const cmpLatest = compareVersions(version, latest);
    if (cmpLatest !== null && cmpLatest < 0) return "outdated";
  }
  if (!minimum && !latest) return "unknown";
  return "current";
}
