import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import {
  createItem, createConcern, completeRecurrence, uncompleteRecurrence, scheduleItem, getToday,
  type Recurrence, type TaskDoc,
  type WorkSession,
} from "@lifeos/core";
import { openDatabase, type LifeOSDB } from "./db";
import { Store } from "./store";
import { exchange, syncBoth } from "./sync";

const T0 = Date.UTC(2026, 9, 29, 10, 0, 0);
const DAY = 86_400_000;

const open: LifeOSDB[] = [];
let n = 0;

async function device(name: string, startMs: number = T0) {
  n += 1;
  const db = openDatabase(`sync-db-${n}-${name}`);
  open.push(db);
  const time = { ms: startMs };
  const store = new Store(db, () => new Date(time.ms).toISOString(), () => time.ms);
  await store.setSetting("deviceId", name);
  const iso = () => new Date(time.ms).toISOString();
  return { store, time, iso };
}

afterEach(async () => {
  for (const db of open.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe("two devices", () => {
  it("syncs a concern created on one device to the other", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const concern = createConcern("What needs clarifying?", a.iso(), "concern-1");
    await a.store.put("concerns", concern);

    expect(await syncBoth(a.store, b.store)).toBe(1);
    expect(await b.store.get("concerns", concern.id)).toEqual(concern);
  });

  it("syncs a task doc created on one device to the other", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const doc: TaskDoc = {
      id: "doc:item-1", itemId: "item-1", body: "Initial notes",
      createdAt: a.iso(), updatedAt: a.iso(),
    };
    await a.store.put("docs", doc);

    expect(await syncBoth(a.store, b.store)).toBe(1);
    expect(await b.store.get("docs", doc.id)).toEqual(doc);
  });

  it("syncs a work session and the later pause edit wins", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const session: WorkSession = {
      id: "session-1", itemId: "item-1", startedAt: a.iso(), startedOn: "2026-10-29",
      createdAt: a.iso(), updatedAt: a.iso(),
    };
    await a.store.put("sessions", session);
    await syncBoth(a.store, b.store);
    expect(await b.store.get("sessions", session.id)).toEqual(session);

    b.time.ms += 2000;
    const onB = (await b.store.get("sessions", session.id))!;
    const pausedAt = b.iso();
    await b.store.put("sessions", { ...onB, endedAt: pausedAt, updatedAt: pausedAt });
    await exchange(b.store, a.store);
    expect(await a.store.get("sessions", session.id)).toMatchObject({ endedAt: pausedAt });

    a.time.ms += 1000;
    const onA = (await a.store.get("sessions", session.id))!;
    const laterPause = a.iso();
    await a.store.put("sessions", { ...onA, endedAt: laterPause, updatedAt: laterPause });
    await syncBoth(a.store, b.store);
    expect(await a.store.get("sessions", session.id)).toMatchObject({ endedAt: laterPause });
    expect(await b.store.get("sessions", session.id)).toEqual(await a.store.get("sessions", session.id));
  });

  it("keeps the later body edit on both devices", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const doc: TaskDoc = {
      id: "doc:item-2", itemId: "item-2", body: "Initial notes",
      createdAt: a.iso(), updatedAt: a.iso(),
    };
    await a.store.put("docs", doc);
    await syncBoth(a.store, b.store);

    a.time.ms += 1000;
    b.time.ms += 2000;
    await a.store.put("docs", { ...doc, body: "Phone edit", updatedAt: a.iso() });
    await b.store.put("docs", { ...doc, body: "Laptop edit", updatedAt: b.iso() });

    await syncBoth(a.store, b.store);
    expect(await a.store.get("docs", doc.id)).toMatchObject({ body: "Laptop edit" });
    expect(await b.store.get("docs", doc.id)).toMatchObject({ body: "Laptop edit" });
  });

  it("a capture on one device reaches the other", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("buy charger"))!;

    expect(await exchange(a.store, b.store)).toBe(1);
    expect(await b.store.get("items", item.id)).toEqual(await a.store.get("items", item.id));
  });

  it("receiving the same events again changes nothing", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    await a.store.capture("x");
    await exchange(a.store, b.store);
    expect(await exchange(a.store, b.store)).toBe(0);
    expect((await b.store.snapshot()).items).toHaveLength(1);
  });

  it("keeps both edits when different fields changed on each device", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("report"))!;
    await syncBoth(a.store, b.store);

    a.time.ms += 1000;
    b.time.ms += 1500;
    await a.store.put("items", { ...item, notes: "call first", updatedAt: a.iso() });
    const onB = (await b.store.get("items", item.id))!;
    await b.store.put("items", { ...onB, dueOn: "2026-10-31", updatedAt: b.iso() });

    await syncBoth(a.store, b.store);
    const ra = await a.store.get("items", item.id);
    const rb = await b.store.get("items", item.id);
    expect(ra).toEqual(rb);
    expect(ra).toMatchObject({ notes: "call first", dueOn: "2026-10-31" });
  });

  it("when the same field changed on both, the later edit wins on both", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("original"))!;
    await syncBoth(a.store, b.store);

    a.time.ms += 1000;
    b.time.ms += 2000;
    await a.store.put("items", { ...item, text: "from phone", updatedAt: a.iso() });
    const onB = (await b.store.get("items", item.id))!;
    await b.store.put("items", { ...onB, text: "from laptop", updatedAt: b.iso() });

    await syncBoth(a.store, b.store);
    expect((await a.store.get("items", item.id))!.text).toBe("from laptop");
    expect((await b.store.get("items", item.id))!.text).toBe("from laptop");
  });

  it("an edit made after receiving beats the edit it saw, even if this clock is far behind", async () => {
    const a = await device("phone", T0 + 10 * DAY); // clock 10 days ahead
    const b = await device("laptop", T0);
    const item = (await a.store.capture("x"))!;
    await exchange(a.store, b.store);

    b.time.ms += 1000;
    const onB = (await b.store.get("items", item.id))!;
    await b.store.put("items", { ...onB, text: "edited on laptop", updatedAt: b.iso() });

    await exchange(b.store, a.store);
    expect((await a.store.get("items", item.id))!.text).toBe("edited on laptop");
  });

  it("ticking the same habit on both devices makes one completion, and un-ticks sync", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const gym = { id: "gym" } as Recurrence;

    await a.store.put("completions", completeRecurrence(gym, "2026-10-30", a.iso()));
    await b.store.put("completions", completeRecurrence(gym, "2026-10-30", b.iso()));
    await syncBoth(a.store, b.store);
    expect((await a.store.snapshot()).completions).toHaveLength(1);
    expect((await b.store.snapshot()).completions).toHaveLength(1);

    a.time.ms += 1000;
    const onA = (await a.store.get("completions", "gym:2026-10-30"))!;
    await a.store.put("completions", uncompleteRecurrence(onA, a.iso()));
    await syncBoth(a.store, b.store);
    expect((await b.store.get("completions", "gym:2026-10-30"))!.deletedAt).toBeDefined();

    b.time.ms += 2000;
    const onB = (await b.store.get("completions", "gym:2026-10-30"))!;
    await b.store.put("completions", completeRecurrence(gym, "2026-10-30", b.iso(), onB));
    await syncBoth(a.store, b.store);
    expect((await a.store.get("completions", "gym:2026-10-30"))!.deletedAt).toBeUndefined();
  });

  it("a soft delete on one device hides the item on the other", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const captured = (await a.store.capture("oops"))!;
    const planned = scheduleItem(captured, "2026-10-30", a.iso());
    await a.store.put("items", planned);
    await syncBoth(a.store, b.store);
    expect(getToday({ date: "2026-10-30", ...(await b.store.snapshot()) }).todo).toHaveLength(1);

    a.time.ms += 1000;
    await a.store.put("items", { ...planned, deletedAt: a.iso(), updatedAt: a.iso() });
    await syncBoth(a.store, b.store);

    const snap = await b.store.snapshot();
    expect(snap.items).toHaveLength(1); // still stored
    expect(getToday({ date: "2026-10-30", ...snap }).todo).toHaveLength(0);
  });
});

describe("records that existed before sync", () => {
  it("backfill gives them events so they reach the other device", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const old = createItem("written before sync", "app", a.iso(), "id-old");
    await a.store.db.items.put(old); // bypasses the Store, like data from before this stage

    expect(await a.store.backfill()).toBe(1);
    expect(await a.store.backfill()).toBe(0); // safe to run again
    await exchange(a.store, b.store);
    expect((await b.store.get("items", "id-old"))!.text).toBe("written before sync");
  });

  it("editing one before backfill still sends the whole record", async () => {
    const a = await device("phone");
    const b = await device("laptop");
    const old = createItem("written before sync", "app", a.iso(), "id-old");
    await a.store.db.items.put(old);

    a.time.ms += 1000;
    await a.store.put("items", { ...old, notes: "added later", updatedAt: a.iso() });
    await exchange(a.store, b.store);

    expect(await b.store.get("items", "id-old")).toMatchObject({
      text: "written before sync",
      notes: "added later",
    });
  });
});

describe("recording changes", () => {
  it("saving an unchanged record records nothing", async () => {
    const a = await device("phone");
    const item = (await a.store.capture("x"))!;
    await a.store.put("items", item);
    expect(await a.store.localEvents()).toHaveLength(1);
  });

  it("numbers events 1, 2, 3 and can fetch only the newer ones", async () => {
    const a = await device("phone");
    const item = (await a.store.capture("x"))!;
    a.time.ms += 1000;
    await a.store.put("items", { ...item, text: "y", updatedAt: a.iso() });
    await a.store.put("items", { ...item, text: "z", updatedAt: a.iso() });
    expect((await a.store.localEvents()).map((e) => e.seq)).toEqual([1, 2, 3]);
    expect((await a.store.localEvents(2)).map((e) => e.seq)).toEqual([3]);
  });
});

describe("interrupted sync", () => {
  async function threeEvents() {
    const a = await device("phone");
    const b = await device("laptop");
    const item = (await a.store.capture("x"))!;
    a.time.ms += 1000;
    await a.store.put("items", { ...item, text: "y", updatedAt: a.iso() });
    a.time.ms += 1000;
    await a.store.put("items", { ...item, text: "z", updatedAt: a.iso() });
    return { a, b, item, events: await a.store.localEvents() };
  }

  it("finishes correctly after a partial delivery", async () => {
    const { a, b, item, events } = await threeEvents();
    await b.store.applyRemote(events.slice(0, 2));
    expect(await b.store.getCursors()).toEqual({ phone: 2 });

    await exchange(a.store, b.store);
    expect(await b.store.getCursors()).toEqual({ phone: 3 });
    expect((await b.store.get("items", item.id))!.text).toBe("z");
  });

  it("does not skip an event after a gap", async () => {
    const { a, b, item, events } = await threeEvents();
    await b.store.applyRemote([events[0]!, events[2]!]); // event 2 never arrived
    expect(await b.store.getCursors()).toEqual({ phone: 1 });

    await exchange(a.store, b.store);
    expect(await b.store.getCursors()).toEqual({ phone: 3 });
    expect(await b.store.get("items", item.id)).toEqual(await a.store.get("items", item.id));
  });
});