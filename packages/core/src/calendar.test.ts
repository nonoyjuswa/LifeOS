import { describe, it, expect } from "vitest";
import { getCalendarMonth, getDashboardStats, monthDays, monthStart, shiftMonth, shortLabel } from "./calendar";
import type { Area, Item } from "./types";

const stamp = "2026-10-01T10:00:00Z";
function item(id: string, over: Partial<Item> = {}): Item {
  return {
    id, text: id, status: "active", source: "app",
    createdAt: stamp, updatedAt: stamp, ...over,
  };
}
function area(id: string, color: string): Area {
  return { id, name: id, color, sortOrder: 0, archived: false, createdAt: stamp, updatedAt: stamp };
}

describe("calendar date helpers", () => {
  it("provides month boundaries and a Sunday-first-compatible sequence of dates", () => {
    expect(monthStart("2026-11-18")).toBe("2026-11-01");
    expect(shiftMonth("2026-11-01", 1)).toBe("2026-12-01");
    expect(shiftMonth("2026-01-01", -1)).toBe("2025-12-01");
    expect(monthDays("2026-02-01")).toHaveLength(28);
  });
});

describe("getCalendarMonth", () => {
  it("filters month, archived and deleted items, labels and colors chips, and marks overdue", () => {
    const chips = getCalendarMonth({
      month: "2026-11-14", today: "2026-11-15",
      areas: [area("work", "#58a6ff")],
      items: [
        item("long", { text: "  This task title is much too long ", areaId: "work", dueOn: "2026-11-15" }),
        item("unknown", { areaId: "missing", dueOn: "2026-11-15", createdAt: "2026-10-02T00:00:00Z" }),
        item("done", { status: "done", dueOn: "2026-11-15" }),
        item("archived", { status: "archived", dueOn: "2026-11-15" }),
        item("deleted", { deletedAt: stamp, dueOn: "2026-11-15" }),
        item("prev", { dueOn: "2026-10-31" }),
        item("next", { dueOn: "2026-12-01" }),
      ],
    });
    expect(chips.get("2026-11-15")).toEqual([
      { itemId: "long", areaId: "work", label: "This task titl…", color: "#58a6ff", done: false, overdue: false },
      { itemId: "unknown", areaId: "missing", label: "unknown", color: "#8b949e", done: false, overdue: false },
      { itemId: "done", label: "done", color: "#8b949e", done: true, overdue: false },
    ]);

    const overdue = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-16", areas: [],
      items: [item("late", { dueOn: "2026-11-15" })],
    });
    expect(overdue.get("2026-11-15")?.[0]?.overdue).toBe(true);
  });

  it("trims short labels and truncates only beyond the limit", () => {
    expect(shortLabel("  a short task ")).toBe("a short task");
    expect(shortLabel("12345", 5)).toBe("12345");
    expect(shortLabel("123456", 5)).toBe("12345…");
  });
});

describe("getDashboardStats", () => {
  it("includes both ends of each seven-day window and excludes deleted items", () => {
    const stats = getDashboardStats({
      today: "2026-11-15",
      items: [
        item("due-first", { dueOn: "2026-11-15" }),
        item("due-last", { status: "inbox", dueOn: "2026-11-21" }),
        item("due-out", { dueOn: "2026-11-22" }),
        item("done-first", { status: "done", completedOn: "2026-11-09" }),
        item("done-last", { status: "done", completedOn: "2026-11-15" }),
        item("done-out", { status: "done", completedOn: "2026-11-08" }),
        item("deleted", { dueOn: "2026-11-15", deletedAt: stamp }),
      ],
    });
    expect(stats).toEqual({ dueNext7: 2, doneLast7: 2 });
  });
});
