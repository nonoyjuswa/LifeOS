import { describe, it, expect } from "vitest";
import {
  getPlan,
  scheduleItem,
  sendToBacklog,
  dropItem,
  deleteItem,
  arrangeDay,
  setItemDue,
  setItemDueTime,
  setItemPriority,
  setItemDeadline,
  renameItem,
} from "./planning";
import type { Item, Recurrence } from "./types";

const stamp = "2026-10-01T00:00:00Z";
const now = "2026-10-29T21:00:00Z";
const tomorrow = "2026-10-30"; // a Friday

let n = 0;
function item(over: Partial<Item> = {}): Item {
  n += 1;
  return {
    id: `item-${n}`,
    text: `task ${n}`,
    status: "active",
    source: "app",
    createdAt: stamp,
    updatedAt: stamp,
    ...over,
  };
}

const gym: Recurrence = {
  id: "gym",
  text: "Gym",
  startDate: "2026-09-01",
  paused: false,
  schedules: [{ effectiveFrom: "2026-09-01", daysOfWeek: [1, 3, 5] }],
  createdAt: stamp,
  updatedAt: stamp,
};

describe("getPlan", () => {
  it("lists unfinished earlier items as leftovers", () => {
    const plan = getPlan({
      date: tomorrow,
      recurrences: [],
      items: [
        item({ text: "old", scheduledFor: "2026-10-28" }),
        item({ text: "future", scheduledFor: "2026-11-02" }),
        item({ text: "finished", status: "done", scheduledFor: "2026-10-28" }),
      ],
    });
    expect(plan.leftovers.map((i) => i.text)).toEqual(["old"]);
  });

  it("shows what is already fixed for the day", () => {
    const plan = getPlan({
      date: tomorrow,
      recurrences: [gym],
      items: [
        item({ text: "planned", scheduledFor: tomorrow }),
        item({ text: "due", dueOn: tomorrow }),
      ],
    });
    expect(plan.fixed.recurrences.map((r) => r.text)).toEqual(["Gym"]);
    expect(plan.fixed.scheduled.map((i) => i.text)).toEqual(["planned"]);
    expect(plan.fixed.due.map((i) => i.text)).toEqual(["due"]);
  });

  it("separates inbox from backlog and does not repeat due items", () => {
    const plan = getPlan({
      date: tomorrow,
      recurrences: [],
      items: [
        item({ text: "raw thought", status: "inbox" }),
        item({ text: "someday" }),
        item({ text: "due", dueOn: tomorrow }),
      ],
    });
    expect(plan.inbox.map((i) => i.text)).toEqual(["raw thought"]);
    expect(plan.backlog.map((i) => i.text)).toEqual(["someday"]);
  });

  it("ignores deleted items", () => {
    const plan = getPlan({
      date: tomorrow,
      recurrences: [],
      items: [item({ status: "inbox", deletedAt: stamp })],
    });
    expect(plan.inbox).toHaveLength(0);
  });
});

describe("planning actions", () => {
  it("trims a renamed task", () => {
    const result = renameItem(item(), "  renamed task  ", now);
    expect(result.text).toBe("renamed task");
    expect(result.updatedAt).toBe(now);
  });

  it("rejects a blank task name", () => {
    expect(() => renameItem(item(), "   ", now)).toThrowError("Give the task a name");
  });

  it("returns the same item when the trimmed name is unchanged", () => {
    const original = item({ text: "same name" });
    expect(renameItem(original, " same name ", now)).toBe(original);
  });

  it("does not modify the original item when renaming", () => {
    const original = item();
    const snapshot = { ...original };
    renameItem(original, "renamed", now);
    expect(original).toEqual(snapshot);
  });

  it("preserves area, status, and dates when renaming", () => {
    const original = item({
      areaId: "area-1",
      status: "active",
      dueOn: "2026-10-30",
      scheduledFor: "2026-10-30",
      scheduledTime: "08:00",
    });
    const result = renameItem(original, "renamed", now);
    expect(result).toMatchObject({
      areaId: "area-1",
      status: "active",
      dueOn: "2026-10-30",
      scheduledFor: "2026-10-30",
      scheduledTime: "08:00",
    });
  });

  it("scheduling an inbox item makes it active and dated", () => {
    const result = scheduleItem(item({ status: "inbox" }), tomorrow, now, "08:00");
    expect(result.status).toBe("active");
    expect(result.scheduledFor).toBe(tomorrow);
    expect(result.scheduledTime).toBe("08:00");
    expect(result.updatedAt).toBe(now);
  });

  it("moving a leftover clears its old time", () => {
    const old = item({ scheduledFor: "2026-10-28", scheduledTime: "15:00" });
    const result = scheduleItem(old, tomorrow, now);
    expect(result.scheduledFor).toBe(tomorrow);
    expect(result.scheduledTime).toBeUndefined();
  });

  it("sending to backlog keeps the item but removes the date", () => {
    const result = sendToBacklog(item({ scheduledFor: "2026-10-28" }), now);
    expect(result.status).toBe("active");
    expect(result.scheduledFor).toBeUndefined();
  });

  it("dropping archives instead of deleting", () => {
    const result = dropItem(item({ scheduledFor: "2026-10-28" }), now);
    expect(result.status).toBe("archived");
    expect(result.deletedAt).toBeUndefined();
  });

  it("deleteItem sets deletedAt and updatedAt to now", () => {
    const result = deleteItem(item(), now);
    expect(result.deletedAt).toBe(now);
    expect(result.updatedAt).toBe(now);
  });

  it("deleteItem does not modify the original item", () => {
    const original = item();
    const snapshot = { ...original };
    deleteItem(original, now);
    expect(original).toEqual(snapshot);
  });

  it("sets and clears an item's due date while updating its timestamp", () => {
    const original = item({ dueOn: tomorrow });
    expect(setItemDue(original, "2026-10-31", now)).toMatchObject({
      dueOn: "2026-10-31", updatedAt: now,
    });
    expect(setItemDue(original, undefined, now).dueOn).toBeUndefined();
    expect(original.dueOn).toBe(tomorrow);
  });

  it("sets a deadline time without modifying the original", () => {
    const original = item({ dueOn: tomorrow });
    const snapshot = { ...original };
    const result = setItemDueTime(original, "15:30", now);
    expect(result).toMatchObject({ dueTime: "15:30", updatedAt: now });
    expect(original).toEqual(snapshot);
  });

  it("clears a deadline time", () => {
    const result = setItemDueTime(item({ dueOn: tomorrow, dueTime: "15:30" }), undefined, now);
    expect(result.dueTime).toBeUndefined();
    expect(result.updatedAt).toBe(now);
  });

  it("rejects deadline times outside HH:MM 24-hour format", () => {
    for (const time of ["3:30", "24:00", "12:60", "12:3a"]) {
      expect(() => setItemDueTime(item({ dueOn: tomorrow }), time, now))
        .toThrowError("Use a time like 15:30");
    }
  });

  it("requires a deadline date before setting a deadline time", () => {
    expect(() => setItemDueTime(item(), "15:30", now))
      .toThrowError("Set a deadline date first");
  });

  it("sets an item's priority without modifying the original and updates its timestamp", () => {
    const original = item({ priority: "low" });
    const result = setItemPriority(original, "high", now);
    expect(result).toMatchObject({ priority: "high", updatedAt: now });
    expect(original.priority).toBe("low");
    expect(original.updatedAt).toBe(stamp);
  });

  it("clears an item's priority and updates its timestamp", () => {
    const result = setItemPriority(item({ priority: "medium" }), undefined, now);
    expect(result.priority).toBeUndefined();
    expect(result.updatedAt).toBe(now);
  });

  it("clears both dates and the deadline time when a deadline is cleared", () => {
    const result = setItemDeadline(
      item({ startOn: tomorrow, dueOn: "2026-10-31", dueTime: "15:30" }),
      undefined,
      undefined,
      now
    );
    expect(result.startOn).toBeUndefined();
    expect(result.dueOn).toBeUndefined();
    expect(result.dueTime).toBeUndefined();
    expect(result.updatedAt).toBe(now);
  });

  it("turns a start-only deadline into a single-day deadline", () => {
    const result = setItemDeadline(item(), tomorrow, undefined, now);
    expect(result.startOn).toBeUndefined();
    expect(result.dueOn).toBe(tomorrow);
  });

  it("clears the start date when start and deadline are equal", () => {
    const result = setItemDeadline(item(), tomorrow, tomorrow, now);
    expect(result.startOn).toBeUndefined();
    expect(result.dueOn).toBe(tomorrow);
  });

  it("rejects a start date after the deadline", () => {
    expect(() => setItemDeadline(item(), "2026-10-31", tomorrow, now))
      .toThrowError("The start can't be after the deadline");
  });

  it("sets a multi-day deadline without modifying the original", () => {
    const original = item({ dueOn: "2026-11-01" });
    const snapshot = { ...original };
    const result = setItemDeadline(original, tomorrow, "2026-11-02", now);
    expect(result).toMatchObject({
      startOn: tomorrow,
      dueOn: "2026-11-02",
      updatedAt: now,
    });
    expect(original).toEqual(snapshot);
  });

  it("a deleted item no longer appears in inbox, backlog, or leftovers", () => {
    const deleted = [
      deleteItem(item({ status: "inbox" }), now),
      deleteItem(item(), now),
      deleteItem(item({ scheduledFor: "2026-10-28" }), now),
    ];
    const plan = getPlan({ date: tomorrow, items: deleted, recurrences: [] });
    expect(plan.inbox).toEqual([]);
    expect(plan.backlog).toEqual([]);
    expect(plan.leftovers).toEqual([]);
  });

  it("arranging assigns sort order by position", () => {
    const [a, b, c] = arrangeDay([item(), item(), item()], now);
    expect([a!.sortOrder, b!.sortOrder, c!.sortOrder]).toEqual([0, 1, 2]);
  });

  it("does not modify the original item", () => {
    const original = item({ status: "inbox" });
    scheduleItem(original, tomorrow, now);
    expect(original.status).toBe("inbox");
  });
});