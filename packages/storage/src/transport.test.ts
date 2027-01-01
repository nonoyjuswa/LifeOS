import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import type { TaskDoc } from "@lifeos/core";
import { openDatabase, type LifeOSDB } from "./db";
import { Store } from "./store";
import { syncWithRemote, type Remote } from "./transport";

const open: LifeOSDB[] = [];
let sequence = 0;

class MemoryRemote implements Remote {
  files = new Map<string, string>();

  async list(): Promise<string[]> {
    return [...this.files.keys()];
  }

  async read(name: string): Promise<string> {
    if (!this.files.has(name)) throw new Error(`Missing ${name}`);
    return this.files.get(name)!;
  }

  async write(name: string, text: string): Promise<void> {
    this.files.set(name, text);
  }
}

async function device(name: string, startMs = Date.UTC(2026, 9, 29, 10, 0, 0)) {
  sequence += 1;
  const db = openDatabase(`transport-db-${sequence}-${name}`);
  open.push(db);
  const time = { ms: startMs };
  const store = new Store(db, () => new Date(time.ms).toISOString(), () => time.ms);
  await store.setSetting("deviceId", name);
  return { store, time, iso: () => new Date(time.ms).toISOString() };
}

afterEach(async () => {
  for (const db of open.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe("syncWithRemote", () => {
  it("keeps items created by both devices", async () => {
    const remote = new MemoryRemote();
    const a = await device("phone");
    const b = await device("laptop");
    await a.store.capture("phone item");
    await b.store.capture("laptop item");

    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);
    await syncWithRemote(a.store, remote);

    expect((await a.store.snapshot()).items).toHaveLength(2);
    expect((await b.store.snapshot()).items).toHaveLength(2);
  });

  it("keeps edits to different fields", async () => {
    const remote = new MemoryRemote();
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("report"))!;
    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);

    b.time.ms += 1000;
    await b.store.put("items", { ...(await b.store.get("items", item.id))!, dueOn: "2026-10-31", updatedAt: b.iso() });
    await syncWithRemote(b.store, remote);
    await syncWithRemote(a.store, remote);

    a.time.ms += 1000;
    await a.store.put("items", { ...(await a.store.get("items", item.id))!, notes: "call first", updatedAt: a.iso() });
    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);

    expect((await a.store.get("items", item.id))?.notes).toBe("call first");
    expect((await b.store.get("items", item.id))?.dueOn).toBe("2026-10-31");
  });

  it("uses the later edit for the same field", async () => {
    const remote = new MemoryRemote();
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("original"))!;
    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);

    a.time.ms += 1000;
    await a.store.put("items", { ...(await a.store.get("items", item.id))!, text: "phone", updatedAt: a.iso() });
    b.time.ms += 2000;
    await b.store.put("items", { ...(await b.store.get("items", item.id))!, text: "laptop", updatedAt: b.iso() });

    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);
    await syncWithRemote(a.store, remote);
    expect((await b.store.get("items", item.id))?.text).toBe("laptop");
  });

  it("syncs soft deletes and a second sync is a no-op", async () => {
    const remote = new MemoryRemote();
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("delete me"))!;
    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);

    a.time.ms += 1000;
    await a.store.put("items", { ...(await a.store.get("items", item.id))!, deletedAt: a.iso(), updatedAt: a.iso() });
    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);

    expect((await b.store.get("items", item.id))?.deletedAt).toBe(a.iso());
    const second = await syncWithRemote(b.store, remote);
    expect(second.received).toBe(0);
  });

  it("skips a damaged remote event file", async () => {
    const remote = new MemoryRemote();
    remote.files.set("events-broken.json", "{not json");
    const a = await device("phone");

    const result = await syncWithRemote(a.store, remote);
    expect(result.damaged).toContain("events-broken.json");
    expect(result.errors).toHaveLength(1);
    expect(remote.files.has("events-phone.json")).toBe(true);
  });

  it("creates a note conflict copy once", async () => {
    const remote = new MemoryRemote();
    const a = await device("phone");
    const b = await device("laptop");
    const doc: TaskDoc = {
      id: "doc:item-note", itemId: "item-note", body: "base",
      createdAt: a.iso(), updatedAt: a.iso(),
    };
    await a.store.put("docs", doc);
    await a.store.put("items", {
      id: "item-note", text: "Project note", status: "active", source: "app",
      createdAt: a.iso(), updatedAt: a.iso(),
    });

    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);
    await syncWithRemote(a.store, remote);

    a.time.ms += 1000;
    b.time.ms += 2000;
    await a.store.put("docs", { ...doc, body: "phone edit", updatedAt: a.iso() });
    await b.store.put("docs", { ...doc, body: "laptop edit", updatedAt: b.iso() });

    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);
    await syncWithRemote(b.store, remote);

    const copies = (await b.store.snapshot()).items.filter((item) =>
      item.text.startsWith("Conflict copy: Project note")
    );
    expect(copies).toHaveLength(1);
  });

  it("does not create a note conflict copy for edits on one side", async () => {
    const remote = new MemoryRemote();
    const a = await device("phone");
    const b = await device("laptop");
    const doc: TaskDoc = {
      id: "doc:item-one-side", itemId: "item-one-side", body: "base",
      createdAt: a.iso(), updatedAt: a.iso(),
    };
    await a.store.put("docs", doc);
    await a.store.put("items", {
      id: "item-one-side", text: "One side", status: "active", source: "app",
      createdAt: a.iso(), updatedAt: a.iso(),
    });
    await syncWithRemote(a.store, remote);
    await syncWithRemote(b.store, remote);
    await syncWithRemote(a.store, remote);

    b.time.ms += 1000;
    await b.store.put("docs", { ...doc, body: "only laptop edit", updatedAt: b.iso() });
    await syncWithRemote(b.store, remote);
    await syncWithRemote(a.store, remote);

    for (const deviceStore of [a.store, b.store]) {
      const copies = (await deviceStore.snapshot()).items.filter((item) =>
        item.text.startsWith("Conflict copy:")
      );
      expect(copies).toHaveLength(0);
    }
  });
});
