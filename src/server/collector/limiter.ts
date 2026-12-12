import { sleep } from "../lib/time";

export class SlidingWindowLimiter {
  private minute: number[] = [];
  private hour: number[] = [];
  private lastAcquireAt = 0;

  constructor(
    private readonly maxPerMinute: number,
    private readonly maxPerHour: number,
    private readonly minIntervalMs = 500,
    private readonly clock: () => number = Date.now,
  ) {}

  private prune(now: number): void {
    this.minute = this.minute.filter((ts) => now - ts < 60_000);
    this.hour = this.hour.filter((ts) => now - ts < 3_600_000);
  }

  async acquire(): Promise<void> {
    for (;;) {
      const now = this.clock();
      this.prune(now);
      const minuteWait =
        this.minute.length >= this.maxPerMinute
          ? 60_000 - (now - this.minute[0]!) + 10
          : 0;
      const hourWait =
        this.hour.length >= this.maxPerHour
          ? 3_600_000 - (now - this.hour[0]!) + 10
          : 0;
      const spacingWait = this.lastAcquireAt + this.minIntervalMs - now;
      const wait = Math.max(minuteWait, hourWait, spacingWait);
      if (wait <= 0) {
        this.minute.push(now);
        this.hour.push(now);
        this.lastAcquireAt = now;
        return;
      }
      await sleep(wait);
    }
  }

  countLastHour(): number {
    const now = this.clock();
    this.prune(now);
    return this.hour.length;
  }
}
