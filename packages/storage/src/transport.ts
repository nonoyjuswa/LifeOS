import { compareHlc, createItem, type SyncEvent } from "@lifeos/core";
import type { Store } from "./store";

export interface Remote {
  list(): Promise<string[]>;
  read(name: string): Promise<string>;
  write(name: string, text: string): Promise<void>;
}

export type SyncResult = {
  received: number;
  sent: number;
  damaged: string[];
  errors: string[];
};

const ENTITIES = new Set([
  "items", "recurrences", "completions", "projects", "goals", "journal",
  "areas", "concerns", "docs", "sessions",
]);

function validEvent(value: unknown): value is SyncEvent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  return typeof event.device === "string" && event.device.length > 0
    && Number.isInteger(event.seq) && (event.seq as number) > 0
    && typeof event.hlc === "string" && event.hlc.length > 0
    && typeof event.entity === "string" && ENTITIES.has(event.entity)
    && typeof event.entityId === "string" && event.entityId.length > 0
    && !!event.fields && typeof event.fields === "object" && !Array.isArray(event.fields);
}

function parseEvents(text: string): SyncEvent[] {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value) || !value.every(validEvent)) {
    throw new Error("Damaged sync event file");
  }
  return value;
}

async function createNoteConflictCopies(
  store: Store,
  remoteEvents: SyncEvent[],
  sentSeq: number,
  thisDevice: string,
  initialized: boolean
): Promise<void> {
  if (!initialized) return;
  const devices = new Set([thisDevice, ...remoteEvents.map((event) => event.device)]);
  const copyOwner = [...devices].sort()[0];
  if (copyOwner !== thisDevice) return;

  const localEvents = await store.localEvents(sentSeq);
  const localBodies = new Map<string, SyncEvent>();
  for (const event of localEvents) {
    if (event.entity !== "docs" || typeof event.fields.body !== "string") continue;
    const previous = localBodies.get(event.entityId);
    if (!previous || compareHlc(event.hlc, previous.hlc) > 0) localBodies.set(event.entityId, event);
  }

  const remoteBodies = new Map<string, SyncEvent>();
  for (const event of remoteEvents) {
    if (event.entity !== "docs" || typeof event.fields.body !== "string") continue;
    const previous = remoteBodies.get(event.entityId);
    if (!previous || compareHlc(event.hlc, previous.hlc) > 0) remoteBodies.set(event.entityId, event);
  }

  for (const [docId, localEvent] of localBodies) {
    const remoteEvent = remoteBodies.get(docId);
    if (!remoteEvent) continue;
    const localText = localEvent.fields.body as string;
    const remoteText = remoteEvent.fields.body as string;
    if (localText === remoteText) continue;

    const key = `noteConflict:${docId}:${localEvent.hlc}:${remoteEvent.hlc}`;
    if (await store.getSetting(key, false)) continue;

    const loser = compareHlc(localEvent.hlc, remoteEvent.hlc) >= 0 ? remoteText : localText;
    const localDoc = await store.get("docs", docId);
    const itemId = localDoc?.itemId
      ?? (typeof remoteEvent.fields.itemId === "string" ? remoteEvent.fields.itemId : docId);
    const task = await store.get("items", itemId);
    const title = task?.text || itemId;
    const stamp = new Date().toISOString();
    const copy = createItem(`Conflict copy: ${title}`, "app", stamp);
    await store.put("items", { ...copy, notes: loser });
    await store.setSetting(key, true);
  }
}

export async function syncWithRemote(store: Store, remote: Remote): Promise<SyncResult> {
  await store.backfill();

  const thisDevice = await store.deviceId();
  const sentSeqKey = `syncSentSeq:${thisDevice}`;
  const initializedKey = `syncInitialized:${thisDevice}`;
  const sentSeq = await store.getSetting<number>(sentSeqKey, 0);
  const initialized = await store.getSetting<boolean>(initializedKey, false);
  const result: SyncResult = { received: 0, sent: 0, damaged: [], errors: [] };
  const names = await remote.list();
  const remoteEvents: SyncEvent[] = [];
  const cursors = await store.getCursors();

  for (const name of names) {
    const match = /^events-(.+)\.json$/.exec(name);
    if (!match || match[1] === thisDevice) continue;

    try {
      const events = parseEvents(await remote.read(name));
      remoteEvents.push(...events.filter((event) =>
        event.seq > (cursors[event.device] ?? 0)
      ));
      result.received += await store.applyRemote(events);
    } catch (error) {
      result.damaged.push(name);
      result.errors.push(
        `Skipped damaged remote file ${name}: ${error instanceof Error ? error.message : "Couldn't read or validate it."}`
      );
    }
  }

  await createNoteConflictCopies(store, remoteEvents, sentSeq, thisDevice, initialized);

  const sentEvents = await store.localEvents();
  await remote.write(`events-${thisDevice}.json`, JSON.stringify(sentEvents, null, 2));
  const latestSentSeq = sentEvents.length > 0 ? sentEvents[sentEvents.length - 1]!.seq : sentSeq;
  await store.setSetting(sentSeqKey, latestSentSeq);
  await store.setSetting(initializedKey, true);
  result.sent = sentEvents.length;
  return result;
}
