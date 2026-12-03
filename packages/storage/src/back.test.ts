import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import { openDatabase, type LifeOSDB } from "./db";
import { Store } from "./store";
import { exportBackup, importBackup } from "./backup";
import { createConcern, type TaskDoc, type WorkSession } from "@lifeos/core";

const open: LifeOSDB[] = [];
let n = 0;
function makeStore() {
  n += 1;
  const db = openDatabase(`backup-db-${n}`);
  open.push(db);
  return new Store(db, () => "2026-10-29T10:00:00Z");
}

afterEach(async () => {
  for (const db of open.splice(0)) {
    db.close();
    await db.delete();
  }
});

async function backupText(store: Store) {
  return JSON.stringify(await exportBackup(store, "2026-10-29T12:00:00Z"));
}

describe("export and import", () => {
  it("exports and imports concerns", async () => {
    const a = makeStore();
    const b = makeStore();
    const concern = createConcern("What should I clarify?", "2026-10-29T10:00:00Z", "concern-1");
    await a.put("concerns", concern);

    await importBackup(b, await backupText(a));
    expect((await b.snapshot()).concerns).toEqual([concern]);
  });

  it("exports and imports task docs", async () => {
    const a = makeStore();
    const b = makeStore();
    const doc: TaskDoc = {
      id: "doc:item-1", itemId: "item-1", body: "## Notes",
      createdAt: "2026-10-29T10:00:00Z", updatedAt: "2026-10-29T10:00:00Z",
    };
    await a.put("docs", doc);

    await importBackup(b, await backupText(a));
    expect((await b.snapshot()).docs).toEqual([doc]);
  });

  it("exports and imports work sessions", async () => {
    const a = makeStore();
    const b = makeStore();
    const session: WorkSession = {
      id: "session-1", itemId: "item-1", startedAt: "2026-10-29T10:00:00Z",
      startedOn: "2026-10-29", createdAt: "2026-10-29T10:00:00Z", updatedAt: "2026-10-29T10:00:00Z",
    };
    await a.put("sessions", session);

    await importBackup(b, await backupText(a));
    expect((await b.snapshot()).sessions).toEqual([session]);
  });

  it("imports an old-style backup without sessions or docs tables", async () => {
    const a = makeStore();
    const b = makeStore();
    await a.capture("legacy task");
    const oldBackup = JSON.parse(await backupText(a)) as { data: Record<string, unknown> };
    delete oldBackup.data.docs;
    delete oldBackup.data.sessions;

    await importBackup(b, JSON.stringify(oldBackup));
    expect((await b.snapshot()).items).toHaveLength(1);
    expect((await b.snapshot()).docs).toEqual([]);
    expect((await b.snapshot()).sessions).toEqual([]);
  });

  it("moves everything to an empty device, including soft deletes", async () => {
    const a = makeStore();
    const b = makeStore();
    await a.capture("keep me");
    const gone = (await a.capture("delete me"))!;
    await a.put("items", { ...gone, deletedAt: "2026-10-29T11:00:00Z", updatedAt: "2026-10-29T11:00:00Z" });

    const result = await importBackup(b, await backupText(a));
    expect(result).toEqual({ added: 2, updated: 0, skipped: 0 });

    const items = (await b.snapshot()).items;
    expect(items.map((i) => i.text).sort()).toEqual(["delete me", "keep me"]);
    expect(items.find((i) => i.id === gone.id)!.deletedAt).toBeDefined();
  });

  it("importing the same file again changes nothing", async () => {
    const a = makeStore();
    const b = makeStore();
    await a.capture("x");
    const text = await backupText(a);
    await importBackup(b, text);
    expect(await importBackup(b, text)).toEqual({ added: 0, updated: 0, skipped: 1 });
  });

  it("does not overwrite something edited since the backup", async () => {
    const a = makeStore();
    const b = makeStore();
    const item = (await a.capture("original"))!;
    const text = await backupText(a);
    await importBackup(b, text);

    await b.put("items", { ...item, text: "edited", updatedAt: "2026-10-30T10:00:00Z" });
    await importBackup(b, text);
    expect((await b.get("items", item.id))!.text).toBe("edited");
  });

  it("replaces an older copy with a newer one from the backup", async () => {
    const a = makeStore();
    const b = makeStore();
    const item = (await a.capture("original"))!;
    await importBackup(b, await backupText(a));

    await a.put("items", { ...item, text: "newer", updatedAt: "2026-10-30T10:00:00Z" });
    const result = await importBackup(b, await backupText(a));
    expect(result.updated).toBe(1);
    expect((await b.get("items", item.id))!.text).toBe("newer");
  });

  it("gives imported records sync events", async () => {
    const a = makeStore();
    const b = makeStore();
    await a.capture("x");
    await importBackup(b, await backupText(a));
    expect((await b.localEvents()).length).toBeGreaterThan(0);
  });

  it("rejects a bad file without changing anything", async () => {
    const b = makeStore();
    await expect(importBackup(b, "nope")).rejects.toThrow();
    expect((await b.snapshot()).items).toHaveLength(0);
  });
});