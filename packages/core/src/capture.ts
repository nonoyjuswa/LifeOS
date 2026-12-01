import type { ISODate, Item, Timestamp } from "./types";
import { completeItem } from "./completion";

/** Builds a new inbox item. Text is the only thing you ever have to provide. */
export function createItem(
  text: string,
  source: Item["source"],
  now: Timestamp,
  id: string = crypto.randomUUID()
): Item {
  const clean = text.trim();
  if (!clean) throw new Error("Nothing to capture");
  return {
    id,
    text: clean,
    status: "inbox",
    source,
    createdAt: now,
    updatedAt: now,
  };
}

/** Records something you already did, without it ever being planned or captured first. */
export function createDoneItem(
  text: string,
  source: Item["source"],
  now: Timestamp,
  on: ISODate,
  id: string = crypto.randomUUID()
): Item {
  return completeItem(createItem(text, source, now, id), now, on);
}

/** Creates an active task directly inside an area. */
export function createAreaTask(
  text: string,
  areaId: string,
  dueOn: ISODate | undefined,
  now: Timestamp,
  id: string = crypto.randomUUID()
): Item {
  return {
    ...createItem(text, "app", now, id),
    status: "active",
    areaId,
    dueOn,
  };
}