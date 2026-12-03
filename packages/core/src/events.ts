import { compareHlc } from "./hlc";

export type EntityKind =
  | "items" | "recurrences" | "completions" | "projects" | "goals" | "journal" | "areas" | "concerns" | "docs" | "sessions";

/** One change to one record. `null` means "this field was cleared". */
export type SyncEvent = {
  device: string;
  seq: number;                       // per-device counter: 1, 2, 3...
  hlc: string;                       // when it happened, in clock order
  entity: EntityKind;
  entityId: string;
  fields: Record<string, unknown>;
};

type Rec = Record<string, unknown>;

function same(a: unknown, b: unknown): boolean {
  // undefined and "missing" count as the same thing
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * The fields that differ between the old and new version of a record.
 * A new record has no old version, so every field counts. A cleared field becomes null.
 */
export function diffRecord(before: Rec | undefined, after: Rec): Rec {
  const out: Rec = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
  keys.delete("id");
  for (const key of keys) {
    const was = before?.[key];
    const now = after[key];
    if (same(now, was)) continue;
    out[key] = now === undefined ? null : now;
  }
  return out;
}

/** What we know about one record: its current fields, and when each field was last changed. */
export type EntityState = {
  record?: Rec;
  clocks: Record<string, string>;
};

/**
 * Applies one event. For each field, the newer change wins. Replaying the same
 * event does nothing, and the final result doesn't depend on the order events arrive in.
 */
export function applyEvent(
  state: EntityState,
  event: SyncEvent
): { state: EntityState; changed: boolean } {
  let record = state.record;
  let clocks = state.clocks;
  let changed = false;

  for (const [field, value] of Object.entries(event.fields)) {
    const seen = clocks[field];
    if (seen !== undefined && compareHlc(event.hlc, seen) <= 0) continue;

    if (!changed) {
      record = { ...(record ?? { id: event.entityId }) };
      clocks = { ...clocks };
      changed = true;
    }
    if (value === null) delete record![field];
    else record![field] = value;
    clocks[field] = event.hlc;
  }

  return { state: changed ? { record, clocks } : state, changed };
}

// ---- Knowing what's new ----

/** For each other device: the last event number we have fully applied. */
export type Cursors = Record<string, number>;

/** Events we haven't applied yet, in a safe order. */
export function pendingEvents(events: SyncEvent[], cursors: Cursors): SyncEvent[] {
  return events
    .filter((e) => e.seq > (cursors[e.device] ?? 0))
    .sort((a, b) => a.device.localeCompare(b.device) || a.seq - b.seq);
}

/**
 * Moves each cursor forward, but only through an unbroken run of event numbers.
 * If event 5 is missing, the cursor stops at 4, so 5 is picked up next time.
 * Re-applying an event is harmless, so stopping early is always safe.
 */
export function advanceCursors(cursors: Cursors, applied: SyncEvent[]): Cursors {
  const next = { ...cursors };
  const sorted = [...applied].sort((a, b) => a.seq - b.seq);
  for (const e of sorted) {
    if (e.seq === (next[e.device] ?? 0) + 1) next[e.device] = e.seq;
  }
  return next;
}