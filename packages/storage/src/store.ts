import type { EntityTable } from "dexie";
import {
  createItem, diffRecord, applyEvent, pendingEvents, advanceCursors, HybridClock,
  type Item, type Recurrence, type Completion,
  type Project, type Goal, type JournalEntry,
  type SyncEvent, type Cursors, type Area, type Concern, planCategoryMigration,
  type TaskDoc,
  type WorkSession,
} from "@lifeos/core";
import type { LifeOSDB } from "./db";

type Records = {
  items: Item;
  recurrences: Recurrence;
  completions: Completion;
  projects: Project;
  goals: Goal;
  journal: JournalEntry;
  areas: Area;
  concerns: Concern;
  docs: TaskDoc;
  sessions: WorkSession;
};
export type TableName = keyof Records;

export type Snapshot = { [K in TableName]: Records[K][] };

const TABLES: TableName[] = ["items", "recurrences", "completions", "projects", "goals", "journal", "areas", "concerns", "docs", "sessions"];
const isTable = (name: string): name is TableName => (TABLES as string[]).includes(name);

type Rec = Record<string, unknown>;

export class Store {
  private devicePromise?: Promise<string>;

  constructor(
    readonly db: LifeOSDB,
    private clock: () => string = () => new Date().toISOString(),
    private nowMs: () => number = () => Date.now()
  ) {}

  private table(name: TableName) {
    return this.db[name] as EntityTable<{ id: string }, "id">;
  }

  /** Every table a local write touches. A transaction must list them all up front. */
  private writeTables(name: TableName) {
    return [this.table(name), this.db.clocks, this.db.events, this.db.settings];
  }

  // ---- Writing ----

  /** Every local write goes through here, and is recorded as a sync event. */
  async put<T extends TableName>(table: T, record: Records[T]): Promise<void> {
    await this.putMany(table, [record]);
  }

  /** Saves several records in one all-or-nothing transaction. */
  async putMany<T extends TableName>(table: T, records: Records[T][]): Promise<void> {
    if (records.length === 0) return;
    const device = await this.deviceId();
    await this.db.transaction("rw", this.writeTables(table), async () => {
      for (const record of records) {
        const before = (await this.table(table).get(record.id)) as Rec | undefined;

        // A record that predates sync has no history yet. Publish its full current
        // state first, or the other device would only ever see this one change.
        if (before && !(await this.db.clocks.get(`${table}:${record.id}`))) {
          await this.emit(table, before, undefined, device);
        }

        await this.emit(table, record as unknown as Rec, before, device);
        await this.table(table).put(record);
      }
    });
  }

  async get<T extends TableName>(table: T, id: string): Promise<Records[T] | undefined> {
    return (await this.table(table).get(id)) as Records[T] | undefined;
  }

  /** Everything, in one read. Fine at personal scale, and it feeds the core's pure functions directly. */
  async snapshot(): Promise<Snapshot> {
    return this.db.transaction("r", TABLES.map((t) => this.db[t]), async () => {
      const lists = await Promise.all(TABLES.map((t) => this.db[t].toArray()));
      return Object.fromEntries(TABLES.map((t, i) => [t, lists[i]])) as Snapshot;
    });
  }

  // ---- Sync ----

  /** Must run inside a transaction that includes the clocks, events and settings tables. */
  private async emit(
    table: TableName,
    after: Rec,
    before: Rec | undefined,
    device: string
  ): Promise<boolean> {
    const fields = diffRecord(before, after);
    if (Object.keys(fields).length === 0) return false;

    const hlc = await this.nextStamp(device);
    const seq = await this.nextSeq();
    const id = after.id as string;
    const key = `${table}:${id}`;

    const row = await this.db.clocks.get(key);
    const clocks = { ...(row?.clocks ?? {}) };
    for (const field of Object.keys(fields)) clocks[field] = hlc;

    await this.db.clocks.put({ key, clocks });
    await this.db.events.put({ device, seq, hlc, entity: table, entityId: id, fields });
    return true;
  }

  private async nextStamp(device: string): Promise<string> {
    const row = await this.db.settings.get("hlc");
    const clock = new HybridClock(device, row?.value as string | undefined, this.nowMs);
    const hlc = clock.tick();
    await this.db.settings.put({ key: "hlc", value: clock.last });
    return hlc;
  }

  private async nextSeq(): Promise<number> {
    const row = await this.db.settings.get("seq");
    const next = ((row?.value as number | undefined) ?? 0) + 1;
    await this.db.settings.put({ key: "seq", value: next });
    return next;
  }

  /** This device's own events, oldest first. The transport publishes these. */
  async localEvents(afterSeq = 0): Promise<SyncEvent[]> {
    const device = await this.deviceId();
    return this.db.events
      .where("device").equals(device)
      .filter((e) => e.seq > afterSeq)
      .sortBy("seq");
  }

  async getCursors(): Promise<Cursors> {
    return this.getSetting<Cursors>("cursors", {});
  }

  /**
   * Merges events from other devices. Safe to call with events already seen,
   * with events out of order, and with a partial batch. Returns how many changed something.
   */
  async applyRemote(events: SyncEvent[]): Promise<number> {
    const device = await this.deviceId();
    const foreign = events.filter((e) => e.device !== device);
    if (foreign.length === 0) return 0;

    const tables = [...TABLES.map((t) => this.table(t)), this.db.clocks, this.db.settings];
    return this.db.transaction("rw", tables, async () => {
      const cursors = await this.getCursors();
      const pending = pendingEvents(foreign, cursors);
      if (pending.length === 0) return 0;

      const hlcRow = await this.db.settings.get("hlc");
      const clock = new HybridClock(device, hlcRow?.value as string | undefined, this.nowMs);

      let changedCount = 0;
      for (const e of pending) {
        clock.observe(e.hlc);
        if (!isTable(e.entity)) continue; // from a newer version of the app: skip, don't crash

        const tbl = this.table(e.entity);
        const key = `${e.entity}:${e.entityId}`;
        const record = (await tbl.get(e.entityId)) as Rec | undefined;
        const row = await this.db.clocks.get(key);

        const result = applyEvent({ record, clocks: row?.clocks ?? {} }, e);
        if (result.changed) {
          await tbl.put(result.state.record as { id: string });
          await this.db.clocks.put({ key, clocks: result.state.clocks });
          changedCount += 1;
        }
      }

      await this.db.settings.put({ key: "hlc", value: clock.last });
      await this.db.settings.put({ key: "cursors", value: advanceCursors(cursors, pending) });
      return changedCount;
    });
  }

  /**
   * Gives events to records that existed before sync did. Safe to run on every
   * app start: it skips anything that already has a history.
   */
  async backfill(): Promise<number> {
    const device = await this.deviceId();
    let count = 0;
    for (const name of TABLES) {
      await this.db.transaction("rw", this.writeTables(name), async () => {
        const rows = await this.table(name).toArray();
        for (const row of rows) {
          if (await this.db.clocks.get(`${name}:${row.id}`)) continue;
          if (await this.emit(name, row as unknown as Rec, undefined, device)) count += 1;
        }
      });
    }
    return count;
  }

  /** Turns the old Health/Skills/Money categories into areas. Safe to run on every start. */
  async migrateCategories(): Promise<number> {
    const snap = await this.snapshot();
    const plan = planCategoryMigration(snap.recurrences, snap.areas, this.clock());
    await this.putMany("areas", plan.areas);
    await this.putMany("recurrences", plan.recurrences);
    return plan.recurrences.length;
  }

  // ---- Capture ----

  /** The fastest path from thought to Inbox. Returns undefined if the text is blank. */
  async capture(text: string, source: Item["source"] = "quick"): Promise<Item | undefined> {
    if (!text.trim()) return undefined;
    const item = createItem(text, source, this.clock());
    await this.put("items", item);
    return item;
  }

  // ---- Settings ----

  async getSetting<T>(key: string, fallback: T): Promise<T> {
    const row = await this.db.settings.get(key);
    return row ? (row.value as T) : fallback;
  }

  async setSetting(key: string, value: unknown): Promise<void> {
    await this.db.settings.put({ key, value });
  }

  /** Created once per device and kept forever. Names this device's events and its file on Drive. */
  deviceId(): Promise<string> {
    this.devicePromise ??= this.loadDeviceId();
    return this.devicePromise;
  }

  private async loadDeviceId(): Promise<string> {
    const existing = await this.getSetting<string | undefined>("deviceId", undefined);
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    await this.setSetting("deviceId", fresh);
    return fresh;
  }
}