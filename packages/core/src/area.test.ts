import { describe, it, expect } from "vitest";
import {
  createArea, renameArea, archiveArea, restoreArea, reorderAreas,
  activeAreas, archivedAreas, planCategoryMigration, legacyAreaId,
} from "./area";
import type { Area, Recurrence } from "./types";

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