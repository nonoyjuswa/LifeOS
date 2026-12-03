import { describe, it, expect } from "vitest";
import {
  getCalendarMonth, getDashboardStats, getWeekGrid, monthDays, monthGrid, monthStart,
  shiftMonth, shiftWeek, shortLabel, weekDays, weekStart,
} from "./calendar";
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

  it("provides Sunday-start week dates and shifts across month and year boundaries", () => {
    expect(weekStart("2026-11-15")).toBe("2026-11-15");
    expect(weekStart("2026-11-16")).toBe("2026-11-15");
    expect(weekStart("2026-11-21")).toBe("2026-11-15");
    expect(weekDays("2026-11-18")).toEqual([
      "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18",
      "2026-11-19", "2026-11-20", "2026-11-21",
    ]);
    expect(weekDays("2026-11-18")).toHaveLength(7);
    expect(shiftWeek("2026-11-29", 1)).toBe("2026-12-06");
    expect(shiftWeek("2026-12-27", 1)).toBe("2027-01-03");
    expect(shiftWeek("2027-01-03", -1)).toBe("2026-12-27");
  });

  it("builds Sunday-first month grids with neighboring dates", () => {
    const november = monthGrid("2026-11-01");
    expect(november).toHaveLength(35);
    expect(november[0]).toEqual({ date: "2026-11-01", inMonth: true });
    expect(november[34]).toEqual({ date: "2026-12-05", inMonth: false });

    const october = monthGrid("2026-10-01");
    expect(october).toHaveLength(35);
    expect(october[0]).toEqual({ date: "2026-09-27", inMonth: false });
    expect(october[34]).toEqual({ date: "2026-10-31", inMonth: true });

    const february = monthGrid("2026-02-01");
    expect(february).toHaveLength(28);
    expect(february.every((cell) => cell.inMonth)).toBe(true);

    const december = monthGrid("2026-12-01");
    expect(december).toHaveLength(35);
    expect(december[0]).toEqual({ date: "2026-11-29", inMonth: false });
    expect(december[34]).toEqual({ date: "2027-01-02", inMonth: false });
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
      { itemId: "long", areaId: "work", label: "This task titl…", text: "This task title is much too long", color: "#58a6ff", done: false, overdue: false, part: "single" },
      { itemId: "unknown", areaId: "missing", label: "unknown", text: "unknown", color: "#8b949e", done: false, overdue: false, part: "single" },
      { itemId: "done", label: "done", text: "done", color: "#8b949e", done: true, overdue: false, part: "single" },
    ]);

    const overdue = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-16", areas: [],
      items: [item("late", { dueOn: "2026-11-15" })],
    });
    expect(overdue.get("2026-11-15")?.[0]?.overdue).toBe(true);
  });

  it("includes neighboring dates only when the requested range includes them", () => {
    const items = [
      item("previous", { dueOn: "2026-11-30" }),
      item("next", { dueOn: "2027-01-02" }),
    ];
    const extended = getCalendarMonth({
      month: "2026-12-01", from: "2026-11-29", to: "2027-01-02",
      today: "2026-11-01", areas: [], items,
    });
    expect(extended.get("2026-11-30")?.map((chip) => chip.itemId)).toEqual(["previous"]);
    expect(extended.get("2027-01-02")?.map((chip) => chip.itemId)).toEqual(["next"]);

    const monthOnly = getCalendarMonth({
      month: "2026-12-01", today: "2026-11-01", areas: [], items,
    });
    expect(monthOnly.size).toBe(0);
  });

  it("builds and clips multi-day deadline chips with parts relative to the full span", () => {
    const task = item("multi", { startOn: "2026-11-10", dueOn: "2026-11-12" });
    const full = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-15", areas: [], items: [task],
    });
    expect(["2026-11-10", "2026-11-11", "2026-11-12"].map((date) =>
      full.get(date)?.[0]?.part
    )).toEqual(["start", "middle", "end"]);
    expect(["2026-11-10", "2026-11-11", "2026-11-12"].every((date) =>
      full.get(date)?.[0]?.overdue
    )).toBe(true);

    const clipped = getCalendarMonth({
      month: "2026-11-01", from: "2026-11-11", today: "2026-11-01",
      areas: [], items: [task],
    });
    expect(clipped.get("2026-11-10")).toBeUndefined();
    expect(clipped.get("2026-11-11")?.[0]?.part).toBe("middle");
    expect(clipped.get("2026-11-12")?.[0]?.part).toBe("end");

    const single = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-01", areas: [],
      items: [
        item("equal", { startOn: "2026-11-10", dueOn: "2026-11-10" }),
        item("after", { startOn: "2026-11-12", dueOn: "2026-11-11" }),
      ],
    });
    expect(single.get("2026-11-10")?.[0]?.part).toBe("single");
    expect(single.get("2026-11-11")?.[0]?.part).toBe("single");
    expect(single.get("2026-11-12")).toBeUndefined();

    const clippedBeforeDue = getCalendarMonth({
      month: "2026-12-01", from: "2026-12-01", to: "2026-12-03",
      today: "2026-11-01", areas: [],
      items: [item("long", { startOn: "2026-11-29", dueOn: "2026-12-05" })],
    });
    expect([...clippedBeforeDue.keys()]).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect([...clippedBeforeDue.values()].map((day) => day[0]?.part)).toEqual([
      "middle", "middle", "middle",
    ]);
  });

  it("sorts multi-day chips before single chips", () => {
    const chips = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-01", areas: [],
      items: [
        item("single", { dueOn: "2026-11-11", createdAt: "2026-10-01T00:00:00Z" }),
        item("multi", { startOn: "2026-11-10", dueOn: "2026-11-12", createdAt: "2026-10-02T00:00:00Z" }),
      ],
    });
    expect(chips.get("2026-11-11")?.map((chip) => chip.itemId)).toEqual(["multi", "single"]);
  });

  it("orders chips by status, missing time, time, then creation time", () => {
    const chips = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-01", areas: [],
      items: [
        item("late", { dueOn: "2026-11-11", dueTime: "15:00", createdAt: "2026-10-01T00:00:00Z" }),
        item("done", { status: "done", dueOn: "2026-11-11", dueTime: "09:00", createdAt: "2026-10-01T00:00:00Z" }),
        item("no-time", { dueOn: "2026-11-11", createdAt: "2026-10-01T00:00:00Z" }),
        item("morning-newer", { dueOn: "2026-11-11", dueTime: "09:00", createdAt: "2026-10-02T00:00:00Z" }),
        item("morning-older", { dueOn: "2026-11-11", dueTime: "09:00", createdAt: "2026-10-01T00:00:00Z" }),
      ],
    });
    expect(chips.get("2026-11-11")?.map((chip) => chip.itemId)).toEqual([
      "no-time", "morning-older", "morning-newer", "late", "done",
    ]);
  });

  it("sets calendar time only on single-day and end chips", () => {
    const chips = getCalendarMonth({
      month: "2026-11-01", today: "2026-11-01", areas: [],
      items: [
        item("single", { dueOn: "2026-11-11", dueTime: "15:00" }),
        item("multi", { startOn: "2026-11-10", dueOn: "2026-11-12", dueTime: "18:00" }),
      ],
    });
    expect(chips.get("2026-11-10")?.[0]).not.toHaveProperty("time");
    expect(chips.get("2026-11-11")?.find((chip) => chip.itemId === "single"))
      .toMatchObject({ itemId: "single", time: "15:00" });
    expect(chips.get("2026-11-12")?.[0]).toMatchObject({ itemId: "multi", time: "18:00" });
  });

  it("trims short labels and truncates only beyond the limit", () => {
    expect(shortLabel("  a short task ")).toBe("a short task");
    expect(shortLabel("12345", 5)).toBe("12345");
    expect(shortLabel("123456", 5)).toBe("12345…");
  });
});

describe("getWeekGrid", () => {
  const makeGrid = (items: Item[]) => getWeekGrid({
    date: "2026-11-18", today: "2026-11-18", areas: [], items,
  });

  it("splits all-day chips from timed chips and groups times by hour", () => {
    const grid = makeGrid([
      item("midnight", { dueOn: "2026-11-18", dueTime: "00:30" }),
      item("late", { dueOn: "2026-11-18", dueTime: "23:45" }),
      item("all-day", { dueOn: "2026-11-18" }),
    ]);

    expect(grid.allDay.get("2026-11-18")?.map((chip) => chip.itemId)).toEqual(["all-day"]);
    expect(grid.timed.get("2026-11-18")?.get(0)?.map((chip) => chip.itemId)).toEqual(["midnight"]);
    expect(grid.timed.get("2026-11-18")?.get(23)?.map((chip) => chip.itemId)).toEqual(["late"]);
  });

  it("keeps multi-day starts and middle chips all-day, and splits end chips by time", () => {
    const grid = makeGrid([
      item("multi-timed", {
        startOn: "2026-11-17", dueOn: "2026-11-19", dueTime: "14:30",
      }),
      item("multi-no-time", { startOn: "2026-11-17", dueOn: "2026-11-20" }),
    ]);

    expect(grid.allDay.get("2026-11-17")?.map((chip) => chip.itemId)).toEqual([
      "multi-timed", "multi-no-time",
    ]);
    expect(grid.allDay.get("2026-11-18")?.map((chip) => chip.itemId)).toEqual([
      "multi-timed", "multi-no-time",
    ]);
    expect(grid.timed.get("2026-11-19")?.get(14)?.map((chip) => chip.itemId)).toEqual([
      "multi-timed",
    ]);
    expect(grid.allDay.get("2026-11-20")?.map((chip) => chip.itemId)).toEqual(["multi-no-time"]);
  });

  it("excludes chips outside the week and always initializes all seven days", () => {
    const grid = makeGrid([
      item("before", { dueOn: "2026-11-14" }),
      item("inside", { dueOn: "2026-11-15" }),
      item("after", { dueOn: "2026-11-22" }),
    ]);

    expect(grid.days).toEqual(weekDays("2026-11-18"));
    expect(grid.days).toHaveLength(7);
    expect(grid.days.every((day) => grid.allDay.has(day) && grid.timed.has(day))).toBe(true);
    expect([...grid.allDay.values()].flat().map((chip) => chip.itemId)).toEqual(["inside"]);
    expect(grid.days.every((day) => grid.timed.get(day)?.size === 0)).toBe(true);
  });

  it("orders timed chips by time within each hour", () => {
    const grid = makeGrid([
      item("later", { dueOn: "2026-11-18", dueTime: "09:45" }),
      item("earlier", { dueOn: "2026-11-18", dueTime: "09:05" }),
      item("same-hour-next", { dueOn: "2026-11-18", dueTime: "09:30" }),
    ]);

    expect(grid.timed.get("2026-11-18")?.get(9)?.map((chip) => chip.itemId)).toEqual([
      "earlier", "same-hour-next", "later",
    ]);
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
