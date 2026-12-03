import { describe, it, expect } from "vitest";
import type { Item, WorkSession } from "./types";
import {
  closeSession, deleteSession, formatDuration, getInProgress, isStale, pauseWork, sessionsOf,
  startWork, workedMs,
} from "./session";

const t0 = "2026-10-29T10:00:00.000Z";
const t1 = "2026-10-29T11:00:00.000Z";
const t2 = "2026-10-29T12:00:00.000Z";

function session(id: string, itemId = "item", over: Partial<WorkSession> = {}): WorkSession {
  return { id, itemId, startedAt: t0, startedOn: "2026-10-29", createdAt: t0, updatedAt: t0, ...over };
}

function item(id: string, status: Item["status"] = "active", over: Partial<Item> = {}): Item {
  return { id, text: id, status, source: "app", createdAt: t0, updatedAt: t0, ...over };
}

describe("work sessions", () => {
  it("starts a session with the requested fields", () => {
    expect(startWork([], "item", t0, "2026-10-29", "s1")).toEqual([
      { id: "s1", itemId: "item", startedAt: t0, startedOn: "2026-10-29", createdAt: t0, updatedAt: t0 },
    ]);
  });

  it("closes another item's running session when starting work", () => {
    const first = session("s1", "first");
    expect(startWork([first], "second", t1, "2026-10-29", "s2")).toEqual([
      { ...first, endedAt: t1, updatedAt: t1 },
      { id: "s2", itemId: "second", startedAt: t1, startedOn: "2026-10-29", createdAt: t1, updatedAt: t1 },
    ]);
  });

  it("does not start a duplicate running session", () => {
    expect(startWork([session("s1")], "item", t1, "2026-10-29", "s2")).toEqual([]);
  });

  it("ignores deleted open sessions", () => {
    const deleted = session("deleted", "item", { deletedAt: t1 });
    const started = startWork([deleted], "item", t2, "2026-10-29", "new");
    expect(started).toHaveLength(1);
    expect(getInProgress([item("item")], [deleted])).toEqual([]);
  });

  it("pauses all running sessions for an item and returns none when there are no open sessions", () => {
    const a = session("a", "item");
    const b = session("b", "item", { startedAt: t1 });
    const closed = session("closed", "item", { endedAt: t2 });
    expect(pauseWork([a, b, closed], "item", t2)).toEqual([
      { ...a, endedAt: t2, updatedAt: t2 },
      { ...b, endedAt: t2, updatedAt: t2 },
    ]);
    expect(pauseWork([closed], "item", t2)).toEqual([]);
  });

  it("rejects closing a session before it started", () => {
    expect(() => closeSession(session("a"), "2026-10-29T09:59:59.999Z", t1))
      .toThrow("The end can't be before the start");
  });

  it("clamps clock-skewed pauses and starts to the session start", () => {
    const running = session("a", "first", { startedAt: t1 });
    expect(pauseWork([running], "first", t0)[0]).toMatchObject({ endedAt: t1, updatedAt: t0 });
    expect(startWork([running], "second", t0, "2026-10-29", "b")[0]).toMatchObject({
      endedAt: t1, updatedAt: t0,
    });
  });

  it("lists only active, live items with open sessions in start order", () => {
    const sessions = [
      session("late", "late", { startedAt: t1 }),
      session("early", "early"),
      session("early-later", "early", { startedAt: t1 }),
      session("closed", "closed", { endedAt: t1 }),
      session("deleted-session", "deleted-session", { deletedAt: t1 }),
    ];
    const items = [
      item("late"), item("early"), item("done", "done"), item("archived", "archived"),
      item("deleted", "active", { deletedAt: t1 }), item("closed"), item("deleted-session"),
    ];
    expect(getInProgress(items, sessions).map(({ item: found, session: running }) => [found.id, running.id]))
      .toEqual([["early", "early"], ["late", "late"]]);
    expect(sessionsOf([session("new", "x", { startedAt: t1 }), session("old", "x")], "x").map((s) => s.id))
      .toEqual(["old", "new"]);
  });

  it("sums separate work, merges overlaps, counts running work, and ignores deleted sessions", () => {
    const sessions = [
      session("one", "item", { startedAt: t0, endedAt: t1 }),
      session("two", "item", { startedAt: t1, endedAt: t2 }),
      session("three", "item", { startedAt: "2026-10-29T13:00:00.000Z", endedAt: "2026-10-29T13:30:00.000Z" }),
      session("overlap", "item", { startedAt: "2026-10-29T11:30:00.000Z", endedAt: "2026-10-29T12:30:00.000Z" }),
      session("running", "item", { startedAt: "2026-10-29T14:00:00.000Z" }),
      session("reversed", "item", { startedAt: t2, endedAt: t1 }),
      session("deleted", "item", { deletedAt: t1 }),
    ];
    expect(workedMs(sessions.slice(0, 3), "item", Date.parse(t2))).toBe(150 * 60_000);
    expect(workedMs(sessions, "item", Date.parse("2026-10-29T14:30:00.000Z"))).toBe(210 * 60_000);
  });

  it("formats zero, sub-minute, minute, hour, and multi-day durations", () => {
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(-1)).toBe("0m");
    expect(formatDuration(Number.NaN)).toBe("0m");
    expect(formatDuration(30_000)).toBe("<1m");
    expect(formatDuration(25 * 60_000)).toBe("25m");
    expect(formatDuration(65 * 60_000)).toBe("1h 05m");
    expect(formatDuration((26 * 60 + 10) * 60_000)).toBe("26h 10m");
  });

  it("detects stale running sessions only", () => {
    const now = Date.parse(t0) + 60_000;
    expect(isStale(session("old", "item", { startedAt: new Date(now - 12 * 60 * 60 * 1000 - 1).toISOString() }), now)).toBe(true);
    expect(isStale(session("recent", "item", { startedAt: t0 }), now)).toBe(false);
    expect(isStale(session("closed", "item", { endedAt: t1 }), now + 24 * 60 * 60 * 1000)).toBe(false);
  });

  it("soft-deletes and does not mutate input records or arrays", () => {
    const original = session("original");
    const list = [original];
    startWork(list, "other", t1, "2026-10-29", "new");
    pauseWork(list, "item", t1);
    closeSession(original, t1, t1);
    deleteSession(original, t1);
    expect(list).toEqual([session("original")]);
    expect(original.endedAt).toBeUndefined();
    expect(original.deletedAt).toBeUndefined();
    expect(deleteSession(original, t1)).toMatchObject({ deletedAt: t1, updatedAt: t1 });
  });
});
