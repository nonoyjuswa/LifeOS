import { describe, it, expect } from "vitest";
import { HybridClock, compareHlc, formatHlc, parseHlc } from "./hlc";

function clockAt(device: string, start: number, last?: string) {
  const time = { now: start };
  const clock = new HybridClock(device, last, () => time.now);
  return { clock, time };
}

describe("HybridClock", () => {
  it("keeps increasing within the same millisecond", () => {
    const { clock } = clockAt("phone", 1000);
    const a = clock.tick();
    const b = clock.tick();
    const c = clock.tick();
    expect(compareHlc(a, b)).toBe(-1);
    expect(compareHlc(b, c)).toBe(-1);
  });

  it("resets the counter when real time moves forward", () => {
    const { clock, time } = clockAt("phone", 1000);
    clock.tick();
    clock.tick();
    time.now = 2000;
    expect(parseHlc(clock.tick())).toMatchObject({ wall: 2000, counter: 0 });
  });

  it("never goes backwards if the device clock does", () => {
    const { clock, time } = clockAt("phone", 5000);
    const before = clock.tick();
    time.now = 3000;
    expect(compareHlc(before, clock.tick())).toBe(-1);
  });

  it("sorts after anything seen from a device whose clock is ahead", () => {
    const laptop = clockAt("laptop", 9000);
    const phone = clockAt("phone", 1000);
    const remote = laptop.clock.tick();
    phone.clock.observe(remote);
    expect(compareHlc(remote, phone.clock.tick())).toBe(-1);
  });

  it("can be saved and restored", () => {
    const { clock } = clockAt("phone", 1000);
    clock.tick();
    const saved = clock.last!;
    const restored = new HybridClock("phone", saved, () => 500);
    expect(compareHlc(saved, restored.tick())).toBe(-1);
  });
});

describe("clock values", () => {
  it("orders by time, then counter, then device", () => {
    expect(compareHlc(formatHlc({ wall: 1, counter: 0, device: "a" }), formatHlc({ wall: 2, counter: 0, device: "a" }))).toBe(-1);
    expect(compareHlc(formatHlc({ wall: 1, counter: 1, device: "a" }), formatHlc({ wall: 1, counter: 2, device: "a" }))).toBe(-1);
    expect(compareHlc(formatHlc({ wall: 1, counter: 1, device: "a" }), formatHlc({ wall: 1, counter: 1, device: "b" }))).toBe(-1);
  });

  it("round-trips a device id that contains dashes", () => {
    const value = formatHlc({ wall: 123, counter: 4, device: "a-b-c" });
    expect(parseHlc(value)).toEqual({ wall: 123, counter: 4, device: "a-b-c" });
  });
});