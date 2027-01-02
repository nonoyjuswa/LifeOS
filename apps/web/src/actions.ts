import {
  completeItem, uncompleteItem, completeRecurrence, uncompleteRecurrence, completionId,
  scheduleItem, sendToBacklog, dropItem, deleteItem, setItemTime, setItemArea, moveWithin, arrangeDay,
  createRecurrence, deleteRecurrence, createDoneItem, logicalDate, toLocalWallClock,
  DEFAULT_DAY_STARTS_AT, createArea, renameArea, recolorArea, archiveArea, restoreArea, reorderAreas, moveArea, type Area,
  createAreaTask, setItemDue, setItemDueTime, setItemDeadline, createConcern, resolveConcern, reopenConcern, deleteConcern,
  saveDoc, deleteDoc, docIdFor, checklistLeft, checklistProgress, pauseWork, startWork,
  renameItem, setItemPriority,
  createItem, extractLinkedIds, relabelTaskLinks, splitCaptureLines,
  type Item, type Recurrence, type ISODate, type ISOTime, type NewRecurrence, type Concern, type TaskDoc, type Priority,
} from "@lifeos/core";
import { db, store } from "./store";

export const now = () => new Date().toISOString();

// ---- Items ----
export async function completeTask(item: Item, on: ISODate): Promise<void> {
  const doc = await store.get("docs", docIdFor(item.id));
  if (doc && !doc.deletedAt) {
    const progress = checklistProgress(doc.body);
    if (checklistLeft(progress) > 0) {
      throw new Error(`Finish the checklist first (${progress.done} of ${progress.total} done)`);
    }
  }

  const mine = await db.sessions.where("itemId").equals(item.id).toArray();
  const closed = pauseWork(mine, item.id, now());
  if (closed.length) await store.putMany("sessions", closed);
  await store.put("items", completeItem(item, now(), on));
}
export async function startTask(item: Item): Promise<void> {
  const dayStart = await store.getSetting("dayStartsAt", DEFAULT_DAY_STARTS_AT);
  const on = logicalDate(toLocalWallClock(new Date()), dayStart);
  const all = await db.sessions.toArray();
  const changes = startWork(all, item.id, now(), on);
  if (changes.length) await store.putMany("sessions", changes);
}
export async function pauseTask(itemId: string): Promise<void> {
  const mine = await db.sessions.where("itemId").equals(itemId).toArray();
  const closed = pauseWork(mine, itemId, now());
  if (closed.length) await store.putMany("sessions", closed);
}
export const uncheckItem = (item: Item) =>
  store.put("items", uncompleteItem(item, now()));
export const planItem = (item: Item, date: ISODate) =>
  store.put("items", scheduleItem(item, date, now()));
export const toBacklog = (item: Item) =>
  store.put("items", sendToBacklog(item, now()));
export const drop = (item: Item) =>
  store.put("items", dropItem(item, now()));
export const removeItem = (item: Item) =>
  store.put("items", deleteItem(item, now()));
export const changeTime = (item: Item, time: string) =>
  store.put("items", setItemTime(item, time || undefined, now()));
export const changeDue = (item: Item, due: ISODate | undefined) =>
  store.put("items", setItemDue(item, due, now()));
export async function changeDueTime(itemId: string, time: ISOTime | undefined): Promise<void> {
  const fresh = await store.get("items", itemId);
  if (!fresh) return;
  await store.put("items", setItemDueTime(fresh, time, now()));
}
export async function changeDeadline(
  itemId: string,
  startOn: ISODate | undefined,
  dueOn: ISODate | undefined
): Promise<void> {
  const fresh = await store.get("items", itemId);
  if (!fresh) return;
  await store.put("items", setItemDeadline(fresh, startOn, dueOn, now()));
}
export const changeArea = (item: Item, areaId: string) =>
  store.put("items", setItemArea(item, areaId || undefined, now()));
export async function renameTask(itemId: string, text: string): Promise<void> {
  const fresh = await store.get("items", itemId);
  if (!fresh) return;
  const timestamp = now();
  await store.put("items", renameItem(fresh, text, timestamp));
  const linkedDocs = (await db.docs.toArray()).filter((doc) =>
    !doc.deletedAt && extractLinkedIds(doc.body).includes(itemId)
  );
  const updatedDocs = linkedDocs.map((doc) => ({
    ...doc,
    body: relabelTaskLinks(doc.body, itemId, text.trim()),
    updatedAt: timestamp,
  }));
  if (updatedDocs.length) await store.putMany("docs", updatedDocs);
}
export async function changePriority(itemId: string, priority: Priority | undefined): Promise<void> {
  const fresh = await store.get("items", itemId);
  if (!fresh) return;
  await store.put("items", setItemPriority(fresh, priority, now()));
}
export const reorder = (list: Item[], index: number, delta: -1 | 1) =>
  store.putMany("items", arrangeDay(moveWithin(list, index, delta), now()));

// ---- Repeating things ----
export async function tickRecurrence(rec: Recurrence, date: ISODate) {
  const existing = await store.get("completions", completionId(rec.id, date));
  await store.put("completions", completeRecurrence(rec, date, now(), existing));
}
export async function untickRecurrence(rec: Recurrence, date: ISODate) {
  const existing = await store.get("completions", completionId(rec.id, date));
  if (existing) await store.put("completions", uncompleteRecurrence(existing, now()));
}
export const addRecurrence = (input: NewRecurrence, today: ISODate) =>
  store.put("recurrences", createRecurrence(input, today, now()));
export const removeRecurrence = (rec: Recurrence) =>
  store.put("recurrences", deleteRecurrence(rec, now()));

// ---- Logging something already done ----
export async function logDone(text: string) {
  const dayStart = await store.getSetting("dayStartsAt", DEFAULT_DAY_STARTS_AT);
  const on = logicalDate(toLocalWallClock(new Date()), dayStart);
  await store.put("items", createDoneItem(text, "quick", now(), on));
}

export async function saveCaptureLines(text: string, alreadyDone: boolean): Promise<number> {
  const lines = splitCaptureLines(text);
  if (!lines.length) return 0;

  const timestamp = now();
  const records = alreadyDone
    ? await (async () => {
      const dayStart = await store.getSetting("dayStartsAt", DEFAULT_DAY_STARTS_AT);
      const on = logicalDate(toLocalWallClock(new Date()), dayStart);
      return lines.map((line) => createDoneItem(line, "quick", timestamp, on));
    })()
    : lines.map((line) => createItem(line, "quick", timestamp));
  await store.putMany("items", records);
  return records.length;
}

// ---- Areas ----
export const newArea = (name: string, color: string, areas: Area[]) =>
  store.put("areas", createArea(name, color, areas, now()));
export const editAreaName = (area: Area, name: string, areas: Area[]) =>
  store.put("areas", renameArea(area, name, areas, now()));
export const editAreaColor = (area: Area, color: string) =>
  store.put("areas", recolorArea(area, color, now()));
export const hideArea = (area: Area) => store.put("areas", archiveArea(area, now()));
export const showArea = (area: Area) => store.put("areas", restoreArea(area, now()));
export const shiftArea = (active: Area[], index: number, delta: -1 | 1) =>
  store.putMany("areas", reorderAreas(active, index, delta, now()));
export const dropArea = (active: Area[], from: number, to: number) =>
  store.putMany("areas", moveArea(active, from, to, now()));
export const addAreaTask = (text: string, areaId: string, dueOn?: ISODate) =>
  store.put("items", createAreaTask(text, areaId, dueOn, now()));

export async function saveTaskDoc(itemId: string, body: string): Promise<void> {
  const existing = await store.get("docs", docIdFor(itemId));
  if (!body.trim() && (!existing || existing.deletedAt)) return;
  await store.put("docs", saveDoc(itemId, body, now(), existing));
}

export async function removeTaskDoc(itemId: string): Promise<void> {
  const existing = await store.get("docs", docIdFor(itemId));
  if (existing && !existing.deletedAt) {
    await store.put("docs", deleteDoc(existing, now()));
  }
}

// ---- Concerns ----
export const addConcern = (text: string) =>
  store.put("concerns", createConcern(text, now()));
export const answerConcern = (concern: Concern, answer?: string) =>
  store.put("concerns", resolveConcern(concern, answer, now()));
export const reopenConcernAction = (concern: Concern) =>
  store.put("concerns", reopenConcern(concern, now()));
export const removeConcern = (concern: Concern) =>
  store.put("concerns", deleteConcern(concern, now()));