import { describe, it, expect } from "vitest";
import {
  diffRecord, applyEvent, pendingEvents, advanceCursors,
  type EntityState, type SyncEvent,
} from "./events";
import { formatHlc } from "./hlc";

const h = (wall: number, device = "phone", counter = 0) => formatHlc({ wall, counter, device });

function ev(device: string, seq: number, wall: number, fields: Record<string, unknown>): SyncEvent {
  return { device, seq, hlc: h(wall, device), entity: "items", entityId: "i1", fields };
}

const empty = (): EntityState => ({ clocks: {} });
const run = (events: SyncEvent[]) =>
  events.reduce((s, e) => applyEvent(s, e).state, empty()).record;

describe("diffRecord", () => {
  it("treats a new record as all fields changed, except id", () => {
    expect(diffRecord(undefined, { id: "i1", text: "x", status: "inbox" })).toEqual({
      text: "x", status: "inbox",
    });
  });

  it("returns only what changed", () => {
    const before = { id: "i1", text: "x", status: "inbox" };
    expect(diffRecord(before, { ...before, status: "active" })).toEqual({ status: "active" });
  });

  it("marks a cleared field as null", () => {
    const before = { id: "i1", text: "x", scheduledFor: "2026-10-30" };
    expect(diffRecord(before, { id: "i1", text: "x", scheduledFor: undefined })).toEqual({
      scheduledFor: null,
    });
  });

  it("returns nothing when nothing changed", () => {
    const rec = { id: "i1", text: "x", tags: [1, 2] };
    expect(diffRecord(rec, { ...rec, tags: [1, 2] })).toEqual({});
  });
});

describe("applyEvent", () => {
  it("builds a record from its first event", () => {
    expect(run([ev("phone", 1, 1, { text: "x", status: "inbox" })])).toEqual({
      id: "i1", text: "x", status: "inbox",
    });
  });

  it("lets the newer change to a field win", () => {
    const record = run([
      ev("phone", 1, 1, { text: "old" }),
      ev("laptop", 1, 2, { text: "new" }),
    ]);
    expect(record!.text).toBe("new");
  });

  it("ignores an older change that arrives late", () => {
    const record = run([
      ev("laptop", 1, 5, { text: "new" }),
      ev("phone", 1, 2, { text: "old" }),
    ]);
    expect(record!.text).toBe("new");
  });

  it("keeps both edits when different fields were changed", () => {
    const record = run([
      ev("phone", 1, 1, { text: "x", status: "inbox" }),
      ev("phone", 2, 3, { status: "done" }),
      ev("laptop", 1, 2, { scheduledFor: "2026-10-31" }),
    ]);
    expect(record).toEqual({ id: "i1", text: "x", status: "done", scheduledFor: "2026-10-31" });
  });

  it("does nothing when the same event is replayed", () => {
    const e = ev("phone", 1, 1, { text: "x" });
    const first = applyEvent(empty(), e);
    const second = applyEvent(first.state, e);
    expect(second.changed).toBe(false);
    expect(second.state).toBe(first.state);
  });

  it("gives the same result whatever order events arrive in", () => {
    const events = [
      ev("phone", 1, 1, { text: "x", status: "inbox" }),
      ev("laptop", 1, 2, { status: "active", scheduledFor: "2026-10-31" }),
      ev("phone", 2, 3, { status: "done", completedOn: "2026-10-30" }),
    ];
    const expected = run(events);
    expect(run([events[2]!, events[1]!, events[0]!])).toEqual(expected);
    expect(run([events[1]!, events[2]!, events[0]!])).toEqual(expected);
    expect(run([events[2]!, events[0]!, events[1]!])).toEqual(expected);
  });

  it("clears a field when the value is null", () => {
    const record = run([
      ev("phone", 1, 1, { text: "x", completedOn: "2026-10-30" }),
      ev("phone", 2, 2, { completedOn: null }),
    ]);
    expect(record).toEqual({ id: "i1", text: "x" });
  });

  it("lets an un-tick and a re-tick of a completion resolve by time", () => {
    const record = run([
      ev("phone", 1, 1, { date: "2026-10-30" }),
      ev("phone", 2, 2, { deletedAt: "t2" }),
      ev("laptop", 1, 3, { deletedAt: null }),
    ]);
    expect(record!.deletedAt).toBeUndefined();
  });
});

describe("cursors", () => {
  const events = [
    ev("phone", 1, 1, {}), ev("phone", 2, 2, {}), ev("phone", 3, 3, {}),
    ev("laptop", 1, 1, {}),
  ];

  it("finds only events not yet applied, in order", () => {
    const pending = pendingEvents(events, { phone: 2 });
    expect(pending.map((e) => `${e.device}:${e.seq}`)).toEqual(["laptop:1", "phone:3"]);
  });

  it("advances through an unbroken run", () => {
    expect(advanceCursors({}, events)).toEqual({ phone: 3, laptop: 1 });
  });

  it("stops at a gap so the missing event is fetched next time", () => {
    const gappy = [ev("phone", 1, 1, {}), ev("phone", 3, 3, {})];
    expect(advanceCursors({}, gappy)).toEqual({ phone: 1 });
  });
});