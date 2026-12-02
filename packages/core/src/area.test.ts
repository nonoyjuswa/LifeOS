import { describe, it, expect } from "vitest";
import {
  createArea, renameArea, archiveArea, restoreArea, reorderAreas, moveArea,
  activeAreas, archivedAreas, planCategoryMigration, legacyAreaId, getAreaOverview, splitBoxItems,
  getArchivedTasks, getTaskMark, isTaskInRange, sortByUrgency,
} from "./area";
import type { Area, Item, Recurrence } from "./types";

const now = "2026-10-29T10:00:00Z";
const stamp = "2026-10-01T00:00:00Z";

function area(id: string, sortOrder: number, over: Partial<Area> = {}): Area {
  return {
    id, name: id, color: "#58a6ff", sortOrder, archived: false,
    createdAt: stamp, updatedAt: stamp, ...over,
  };
}

function rec(over: Partial<Recurrence> = {}): Recurrence {
  return {
    id: "gym", text: "Gym", startDate: "2026-09-01", paused: false,
    schedules: [{ effectiveFrom: "2026-09-01", daysOfWeek: [1] }],
    createdAt: stamp, updatedAt: stamp, ...over,
  };
}

function task(id: string, over: Partial<Item> = {}): Item {
  return {
    id, text: id, status: "active", source: "app",
    createdAt: stamp, updatedAt: stamp, ...over,
  };
}

describe("getTaskMark", () => {
  const today = "2026-10-29";

  it("marks done items as done", () => {
    expect(getTaskMark(task("done", { status: "done" }), today)).toBe("done");
  });

  it("marks active items scheduled for today as today", () => {
    expect(getTaskMark(task("today", { scheduledFor: today }), today)).toBe("today");
  });

  it("marks active items scheduled for another day as open", () => {
    expect(getTaskMark(task("later", { scheduledFor: "2026-10-30" }), today)).toBe("open");
  });

  it("marks inbox items as open", () => {
    expect(getTaskMark(task("inbox", { status: "inbox", scheduledFor: today }), today)).toBe("open");
  });

  it("keeps a done item marked done even if scheduled today", () => {
    expect(getTaskMark(task("done-today", { status: "done", scheduledFor: today }), today)).toBe("done");
  });
});

describe("getAreaOverview", () => {
  const today = "2026-10-29";

  it("groups items by area in area order", () => {
    const areas = [area("second", 1), area("first", 0)];
    const overview = getAreaOverview({
      areas,
      items: [task("b-task", { areaId: "second" }), task("a-task", { areaId: "first" })],
      today,
    });
    expect(overview.map((box) => box.area.id)).toEqual(["first", "second"]);
    expect(overview.map((box) => box.items.map((item) => item.id))).toEqual([
      ["a-task"], ["b-task"],
    ]);
  });

  it("includes empty areas", () => {
    const overview = getAreaOverview({ areas: [area("empty", 0)], items: [], today });
    expect(overview).toEqual([{ area: area("empty", 0), items: [], open: 0, done: 0 }]);
  });

  it("orders open items by urgency before done items", () => {
    const overview = getAreaOverview({
      areas: [area("a", 0)],
      items: [
        task("later", { areaId: "a", dueOn: "2026-10-31", createdAt: "2026-10-03" }),
        task("done", { areaId: "a", status: "done", completedOn: today, createdAt: "2026-10-02" }),
        task("earlier", { areaId: "a", dueOn: "2026-10-30", createdAt: "2026-10-01" }),
      ],
      today,
    });
    expect(overview[0]!.items.map((item) => item.id)).toEqual(["earlier", "later", "done"]);
    expect(overview[0]).toMatchObject({ open: 2, done: 1 });
  });

  it("returns area items in urgency order", () => {
    const overview = getAreaOverview({
      areas: [area("a", 0)],
      items: [
        task("done", {
          areaId: "a", status: "done", completedOn: today, completedAt: "2026-10-29T10:00:00Z",
        }),
        task("later", { areaId: "a", dueOn: "2026-10-31" }),
        task("urgent", { areaId: "a", dueOn: "2026-10-30", priority: "high" }),
      ],
      today,
    });
    expect(overview[0]!.items.map((item) => item.id)).toEqual(["urgent", "later", "done"]);
  });

  it("hides done items older than seven days and includes the boundary date", () => {
    const overview = getAreaOverview({
      areas: [area("a", 0)],
      items: [
        task("old", { areaId: "a", status: "done", completedOn: "2026-10-22" }),
        task("within", { areaId: "a", status: "done", completedOn: "2026-10-23" }),
        task("today", { areaId: "a", status: "done", completedOn: today }),
      ],
      today,
    });
    expect(overview[0]!.items.map((item) => item.id)).toEqual(["within", "today"]);
    expect(overview[0]).toMatchObject({ open: 0, done: 2 });
  });

  it("excludes archived, deleted, and unfiled items", () => {
    const overview = getAreaOverview({
      areas: [area("a", 0)],
      items: [
        task("archived", { areaId: "a", status: "archived" }),
        task("deleted", { areaId: "a", deletedAt: now }),
        task("unfiled"),
      ],
      today,
    });
    expect(overview[0]!.items).toEqual([]);
  });

  it("excludes items filed under archived areas", () => {
    const overview = getAreaOverview({
      areas: [area("active", 0), area("archived", 1, { archived: true })],
      items: [
        task("visible", { areaId: "active" }),
        task("hidden", { areaId: "archived" }),
      ],
      today,
    });
    expect(overview.map((box) => box.area.id)).toEqual(["active"]);
    expect(overview[0]!.items.map((item) => item.id)).toEqual(["visible"]);
  });

  it("uses the supplied range for done and open items without the rolling done window", () => {
    const overview = getAreaOverview({
      areas: [area("a", 0)],
      today: "2026-10-29",
      range: { from: "2026-10-01", to: "2026-10-25" },
      items: [
        task("done-in-range", { areaId: "a", status: "done", completedOn: "2026-10-02" }),
        task("done-out-of-range", { areaId: "a", status: "done", completedOn: "2026-10-28" }),
        task("scheduled", { areaId: "a", scheduledFor: "2026-10-17" }),
        task("deadline", { areaId: "a", startOn: "2026-10-20", dueOn: "2026-10-30" }),
        task("unfiled", { scheduledFor: "2026-10-17" }),
      ],
    });
    expect(overview[0]!.items.map((item) => item.id)).toEqual([
      "deadline", "scheduled", "done-in-range",
    ]);
    expect(overview[0]).toMatchObject({ open: 2, done: 1 });
  });
});

describe("isTaskInRange", () => {
  const from = "2026-10-12";
  const to = "2026-10-18";
  const today = "2026-10-15";

  it("matches inclusive deadline spans and treats a reversed span as its due date only", () => {
    expect(isTaskInRange(task("start", { startOn: "2026-10-10", dueOn: from }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("overlap", { startOn: "2026-10-17", dueOn: "2026-10-20" }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("outside", { startOn: "2026-10-19", dueOn: "2026-10-20" }), from, to, today)).toBe(false);
    expect(isTaskInRange(task("reversed-in", { startOn: "2026-10-20", dueOn: to }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("reversed-out", { startOn: "2026-10-20", dueOn: "2026-10-19" }), from, to, today)).toBe(false);
  });

  it("matches scheduled dates and completion dates inclusively", () => {
    expect(isTaskInRange(task("scheduled", { scheduledFor: to }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("scheduled-out", { scheduledFor: "2026-10-19" }), from, to, today)).toBe(false);
    expect(isTaskInRange(task("inbox-scheduled", { status: "inbox", scheduledFor: from }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("done", { status: "done", completedOn: from }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("done-end", { status: "done", completedOn: to }), from, to, today)).toBe(true);
    expect(isTaskInRange(task("done-out", { status: "done", completedOn: "2026-10-19" }), from, to, today)).toBe(false);
  });

  it("includes overdue tasks only when today falls within the range", () => {
    const overdue = task("overdue", { dueOn: "2026-10-11" });
    expect(isTaskInRange(overdue, from, to, today)).toBe(true);
    expect(isTaskInRange(overdue, from, to, "2026-10-19")).toBe(false);
    expect(isTaskInRange(task("undated"), from, to, today)).toBe(false);
  });

  it("excludes archived and deleted tasks", () => {
    expect(isTaskInRange(task("archived", { status: "archived", dueOn: from }), from, to, today)).toBe(false);
    expect(isTaskInRange(task("deleted", { dueOn: from, deletedAt: now }), from, to, today)).toBe(false);
  });
});

describe("sortByUrgency", () => {
  it("sorts overdue items before upcoming deadlines", () => {
    const sorted = sortByUrgency([
      task("upcoming", { dueOn: "2026-10-30" }),
      task("overdue", { dueOn: "2026-10-28" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["overdue", "upcoming"]);
  });

  it("sorts earlier deadlines before later deadlines", () => {
    const sorted = sortByUrgency([
      task("later", { dueOn: "2026-11-02" }),
      task("earlier", { dueOn: "2026-10-30" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["earlier", "later"]);
  });

  it("puts items without deadlines last", () => {
    const sorted = sortByUrgency([
      task("no-deadline"),
      task("deadline", { dueOn: "2026-12-01" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["deadline", "no-deadline"]);
  });

  it("uses priority to break deadline ties in high-to-low order with unset before low", () => {
    const sorted = sortByUrgency([
      task("low", { dueOn: "2026-10-30", priority: "low" }),
      task("unset", { dueOn: "2026-10-30" }),
      task("medium", { dueOn: "2026-10-30", priority: "medium" }),
      task("high", { dueOn: "2026-10-30", priority: "high" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["high", "medium", "unset", "low"]);
  });

  it("uses deadline time before priority, with unset times last on the day", () => {
    const sorted = sortByUrgency([
      task("no-time", { dueOn: "2026-10-30", priority: "high" }),
      task("late", { dueOn: "2026-10-30", dueTime: "15:00", priority: "high" }),
      task("early-low", { dueOn: "2026-10-30", dueTime: "09:00", priority: "low" }),
      task("early-high", { dueOn: "2026-10-30", dueTime: "09:00", priority: "high" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual([
      "early-high", "early-low", "late", "no-time",
    ]);
  });

  it("uses creation time as the final open-item tie-break", () => {
    const sorted = sortByUrgency([
      task("newer", { dueOn: "2026-10-30", priority: "high", createdAt: "2026-10-03" }),
      task("older", { dueOn: "2026-10-30", priority: "high", createdAt: "2026-10-01" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["older", "newer"]);
  });

  it("puts done items after open items and sorts done by completion time or creation time", () => {
    const sorted = sortByUrgency([
      task("done-late", { status: "done", completedAt: "2026-10-04", createdAt: "2026-10-01" }),
      task("open", { dueOn: "2026-10-30" }),
      task("done-fallback", { status: "done", createdAt: "2026-10-02" }),
      task("done-middle", { status: "done", completedAt: "2026-10-03", createdAt: "2026-10-05" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual([
      "open", "done-fallback", "done-middle", "done-late",
    ]);
  });

  it("returns a new sorted array without mutating the input", () => {
    const items = [
      task("later", { dueOn: "2026-10-31" }),
      task("earlier", { dueOn: "2026-10-30" }),
    ];
    const sorted = sortByUrgency(items);
    expect(sorted).not.toBe(items);
    expect(items.map((item) => item.id)).toEqual(["later", "earlier"]);
    expect(sorted.map((item) => item.id)).toEqual(["earlier", "later"]);
  });
});

describe("splitBoxItems", () => {
  const today = "2026-10-29";

  it("keeps an item completed today visible", () => {
    const item = task("today", { status: "done", completedOn: today });
    expect(splitBoxItems([item], today)).toEqual({ visible: [item], folded: [] });
  });

  it("folds a done item completed on an earlier day", () => {
    const item = task("earlier", { status: "done", completedOn: "2026-10-28" });
    expect(splitBoxItems([item], today)).toEqual({ visible: [], folded: [item] });
  });

  it("keeps open and inbox items visible", () => {
    const open = task("open");
    const inbox = task("inbox", { status: "inbox" });
    expect(splitBoxItems([open, inbox], today)).toEqual({ visible: [open, inbox], folded: [] });
  });

  it("preserves the input order in both lists", () => {
    const items = [
      task("done-early", { status: "done", completedOn: "2026-10-28" }),
      task("open"),
      task("done-today", { status: "done", completedOn: today }),
      task("inbox", { status: "inbox" }),
      task("done-yesterday", { status: "done", completedOn: "2026-10-27" }),
    ];
    expect(splitBoxItems(items, today)).toEqual({
      visible: [items[1], items[2], items[3]],
      folded: [items[0], items[4]],
    });
  });

  it("returns two empty lists for empty input", () => {
    expect(splitBoxItems([], today)).toEqual({ visible: [], folded: [] });
  });
});

describe("getArchivedTasks", () => {
  it("groups archived items by area order", () => {
    const groups = getArchivedTasks({
      areas: [area("second", 1), area("first", 0)],
      items: [
        task("second-task", { areaId: "second", status: "archived" }),
        task("first-task", { areaId: "first", status: "archived" }),
      ],
    });
    expect(groups.map((group) => group.area?.id)).toEqual(["first", "second"]);
    expect(groups.map((group) => group.items.map((item) => item.id))).toEqual([
      ["first-task"], ["second-task"],
    ]);
  });

  it("ignores non-archived and deleted items", () => {
    const groups = getArchivedTasks({
      areas: [area("a", 0)],
      items: [
        task("active", { areaId: "a" }),
        task("deleted", { areaId: "a", status: "archived", deletedAt: now }),
      ],
    });
    expect(groups).toEqual([]);
  });

  it("includes a group for an archived area", () => {
    const archived = area("old-area", 0, { archived: true });
    const groups = getArchivedTasks({
      areas: [archived],
      items: [task("old-task", { areaId: archived.id, status: "archived" })],
    });
    expect(groups).toEqual([{ area: archived, items: [expect.objectContaining({ id: "old-task" })] }]);
  });

  it("puts unfiled and unknown-area items in the final group with no area", () => {
    const groups = getArchivedTasks({
      areas: [area("a", 0)],
      items: [
        task("unfiled", { status: "archived" }),
        task("unknown", { status: "archived", areaId: "missing" }),
        task("filed", { status: "archived", areaId: "a" }),
      ],
    });
    expect(groups.map((group) => group.area?.id)).toEqual(["a", undefined]);
    expect(groups[1]!.items.map((item) => item.id).sort()).toEqual(["unfiled", "unknown"]);
  });

  it("sorts items newest first inside a group", () => {
    const groups = getArchivedTasks({
      areas: [area("a", 0)],
      items: [
        task("older", { areaId: "a", status: "archived", updatedAt: "2026-10-28T10:00:00Z" }),
        task("newer", { areaId: "a", status: "archived", updatedAt: "2026-10-29T10:00:00Z" }),
      ],
    });
    expect(groups[0]!.items.map((item) => item.id)).toEqual(["newer", "older"]);
  });

  it("omits areas with no archived items", () => {
    const groups = getArchivedTasks({
      areas: [area("empty", 0), area("used", 1)],
      items: [task("archived", { areaId: "used", status: "archived" })],
    });
    expect(groups.map((group) => group.area?.id)).toEqual(["used"]);
  });
});

describe("creating and naming", () => {
  it("trims the name and puts the new area last", () => {
    const a = createArea("  Thesis ", "#fff", [area("x", 4)], now, "t");
    expect(a).toMatchObject({ id: "t", name: "Thesis", sortOrder: 5, archived: false });
  });

  it("rejects a blank name", () => {
    expect(() => createArea(" ", "#fff", [], now)).toThrow(/name/);
  });

  it("rejects a duplicate name, ignoring case", () => {
    expect(() => createArea("sip", "#fff", [area("a", 0, { name: "SIP" })], now)).toThrow(/already exists/);
  });

  it("points to restore when the duplicate is archived", () => {
    const old = area("a", 0, { name: "SIP", archived: true });
    expect(() => createArea("SIP", "#fff", [old], now)).toThrow(/Restore/);
  });

  it("lets an area keep its own name when renamed", () => {
    const a = area("a", 0, { name: "SIP" });
    expect(renameArea(a, "sip", [a], now).name).toBe("sip");
  });

  it("rejects renaming to another area's name", () => {
    const a = area("a", 0, { name: "SIP" });
    const b = area("b", 1, { name: "Thesis" });
    expect(() => renameArea(b, "SIP", [a, b], now)).toThrow();
  });
});

describe("archiving", () => {
  it("hides an area from the active list and keeps it in the archive", () => {
    const a = archiveArea(area("a", 0), now);
    expect(activeAreas([a])).toEqual([]);
    expect(archivedAreas([a])).toHaveLength(1);
    expect(activeAreas([restoreArea(a, now)])).toHaveLength(1);
  });
});

describe("reorderAreas", () => {
  const list = [area("a", 0), area("b", 1), area("c", 2)];

  it("returns only the areas that moved", () => {
    const changed = reorderAreas(list, 1, -1, now);
    expect(changed.map((x) => `${x.id}:${x.sortOrder}`).sort()).toEqual(["a:1", "b:0"]);
  });

  it("does nothing at the edges", () => {
    expect(reorderAreas(list, 0, -1, now)).toEqual([]);
    expect(reorderAreas(list, 2, 1, now)).toEqual([]);
  });
});

describe("moveArea", () => {
  const list = [area("a", 0), area("b", 1), area("c", 2), area("d", 3)];

  it("moves the first area to the last position", () => {
    const changed = moveArea(list, 0, 3, now);
    expect(changed.map((x) => `${x.id}:${x.sortOrder}`)).toEqual([
      "b:0", "c:1", "d:2", "a:3",
    ]);
  });

  it("moves the last area to the first position", () => {
    const changed = moveArea(list, 3, 0, now);
    expect(changed.map((x) => `${x.id}:${x.sortOrder}`)).toEqual([
      "d:0", "a:1", "b:2", "c:3",
    ]);
  });

  it("changes exactly two areas for an adjacent move", () => {
    const changed = moveArea(list, 1, 2, now);
    expect(changed.map((x) => `${x.id}:${x.sortOrder}`).sort()).toEqual(["b:2", "c:1"]);
  });

  it("returns no changes for the same or out-of-range indices", () => {
    expect(moveArea(list, 1, 1, now)).toEqual([]);
    expect(moveArea(list, -1, 1, now)).toEqual([]);
    expect(moveArea(list, 1, list.length, now)).toEqual([]);
  });

  it("normalizes resulting sort orders and preserves timestamps on unchanged areas", () => {
    const changed = moveArea(list, 0, 2, now);
    const result = list.map((original) => changed.find((item) => item.id === original.id) ?? original);
    expect([...result].sort((a, b) => a.sortOrder - b.sortOrder).map((x) => x.sortOrder))
      .toEqual([0, 1, 2, 3]);
    expect(changed.map((x) => x.id).sort()).toEqual(["a", "b", "c"]);
    expect(changed.every((x) => x.updatedAt === now)).toBe(true);
    expect(result.find((x) => x.id === "d")?.updatedAt).toBe(stamp);
  });
});

describe("planCategoryMigration", () => {
  it("creates an area for an old category and links the recurrence", () => {
    const plan = planCategoryMigration([rec({ category: "Health" })], [], now);
    expect(plan.areas).toHaveLength(1);
    expect(plan.areas[0]).toMatchObject({ id: legacyAreaId("Health"), name: "Health" });
    expect(plan.recurrences[0]).toMatchObject({ areaId: legacyAreaId("Health"), category: undefined });
  });

  it("makes one area for several recurrences with the same category", () => {
    const plan = planCategoryMigration(
      [rec({ id: "a", category: "Money" }), rec({ id: "b", category: "Money" })], [], now
    );
    expect(plan.areas).toHaveLength(1);
    expect(plan.recurrences).toHaveLength(2);
  });

  it("reuses the legacy area even if it was renamed", () => {
    const renamed = area(legacyAreaId("Health"), 0, { name: "Fitness" });
    const plan = planCategoryMigration([rec({ category: "Health" })], [renamed], now);
    expect(plan.areas).toEqual([]);
    expect(plan.recurrences[0]!.areaId).toBe(renamed.id);
  });

  it("reuses an area you already made with the same name", () => {
    const mine = area("mine", 0, { name: "health" });
    const plan = planCategoryMigration([rec({ category: "Health" })], [mine], now);
    expect(plan.areas).toEqual([]);
    expect(plan.recurrences[0]!.areaId).toBe("mine");
  });

  it("changes nothing the second time, and skips recurrences with no category", () => {
    const first = planCategoryMigration([rec({ category: "Health" }), rec({ id: "x" })], [], now);
    const second = planCategoryMigration(first.recurrences, first.areas, now);
    expect(second).toEqual({ areas: [], recurrences: [] });
  });
});