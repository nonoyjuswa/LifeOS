import type { SyncEvent } from "@lifeos/core";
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

export async function syncWithRemote(store: Store, remote: Remote): Promise<SyncResult> {
  await store.backfill();

  const thisDevice = await store.deviceId();
  const result: SyncResult = { received: 0, sent: 0, damaged: [], errors: [] };
  const names = await remote.list();

  for (const name of names) {
    const match = /^events-(.+)\.json$/.exec(name);
    if (!match || match[1] === thisDevice) continue;

    try {
      const events = parseEvents(await remote.read(name));
      result.received += await store.applyRemote(events);
    } catch (error) {
      result.damaged.push(name);
      result.errors.push(
        `Skipped damaged remote file ${name}: ${error instanceof Error ? error.message : "Couldn't read or validate it."}`
      );
    }
  }

  const sentEvents = await store.localEvents();
  await remote.write(`events-${thisDevice}.json`, JSON.stringify(sentEvents, null, 2));
  result.sent = sentEvents.length;
  return result;
}
