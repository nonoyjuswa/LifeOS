import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import type { Recurrence } from "@lifeos/core";
import { openDatabase, type LifeOSDB } from "./db";
import { Store } from "./store";

const open: LifeOSDB[] = [];
let n = 0;
function makeStore() {
  n += 1;
  const db = openDatabase(`areas-db-${n}`);
  open.push(db);
  return new Store(db, () => "2026-10-29T10:00:00Z");
}

afterEach(async () => {
  for (const db of open.splice(0)) {
    db.close();
    await db.delete();
  }
});

const legacy: Recurrence = {
  id: "gym", text: "Gym", category: "Health", startDate: "2026-09-01", paused: false,
  schedules: [{ effectiveFrom: "2026-09-01", daysOfWeek: [1] }],
  createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z",
};

describe("migrateCategories", () => {
  it("converts old data once, and records it for sync", async () => {
    const store = makeStore();
    await store.db.recurrences.put(legacy); // old data, saved before areas existed

    expect(await store.migrateCategories()).toBe(1);
    const snap = await store.snapshot();
    expect(snap.areas.map((a) => a.name)).toEqual(["Health"]);
    expect(snap.recurrences[0]).toMatchObject({ areaId: "area-legacy-health" });
    expect(snap.recurrences[0]!.category).toBeUndefined();
    expect((await store.localEvents()).length).toBeGreaterThan(0);

    expect(await store.migrateCategories()).toBe(0);
    expect((await store.snapshot()).areas).toHaveLength(1);
  });
});