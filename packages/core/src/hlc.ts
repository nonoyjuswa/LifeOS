const WALL_DIGITS = 13;
const COUNTER_DIGITS = 5;

export type ParsedHlc = { wall: number; counter: number; device: string };

/** Fixed-width, so comparing two clocks as plain strings gives the right order. */
export function formatHlc({ wall, counter, device }: ParsedHlc): string {
  return `${String(wall).padStart(WALL_DIGITS, "0")}-${String(counter).padStart(COUNTER_DIGITS, "0")}-${device}`;
}

export function parseHlc(value: string): ParsedHlc {
  const [wall, counter, ...rest] = value.split("-");
  const w = Number(wall);
  const c = Number(counter);
  if (!Number.isFinite(w) || !Number.isFinite(c) || rest.length === 0) {
    throw new Error(`Bad clock value: ${value}`);
  }
  return { wall: w, counter: c, device: rest.join("-") }; // device ids contain dashes
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A clock that never goes backwards, even if the device's own clock does,
 * and that jumps ahead of anything it has seen from another device.
 */
export class HybridClock {
  private wall = 0;
  private counter = 0;

  constructor(
    readonly device: string,
    last?: string,
    private nowMs: () => number = Date.now
  ) {
    if (last) {
      const p = parseHlc(last);
      this.wall = p.wall;
      this.counter = p.counter;
    }
  }

  /** The most recent value, to be saved so it survives a restart. */
  get last(): string | undefined {
    return this.wall === 0 && this.counter === 0 ? undefined : this.format();
  }

  /** A fresh stamp for a change made on this device. */
  tick(): string {
    const now = this.nowMs();
    if (now > this.wall) {
      this.wall = now;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
    return this.format();
  }

  /** Call for every stamp received from another device. */
  observe(remote: string): void {
    const r = parseHlc(remote);
    const now = this.nowMs();
    const wall = Math.max(this.wall, r.wall, now);
    let counter: number;
    if (wall === this.wall && wall === r.wall) counter = Math.max(this.counter, r.counter) + 1;
    else if (wall === this.wall) counter = this.counter + 1;
    else if (wall === r.wall) counter = r.counter + 1;
    else counter = 0;
    this.wall = wall;
    this.counter = counter;
  }

  private format(): string {
    return formatHlc({ wall: this.wall, counter: this.counter, device: this.device });
  }
}