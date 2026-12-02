import type { ISODate, ISOTime, Item, Priority, Recurrence, Timestamp } from "./types";
import { recurrenceAppliesOn } from "./today";

export type PlanInput = {
  date: ISODate; // the day being planned (tomorrow by default)
  items: Item[];
  recurrences: Recurrence[];
};

export type PlanView = {
  leftovers: Item[];            // scheduled before `date`, still active
  fixed: {
    recurrences: Recurrence[];  // repeating things that apply on `date`
    scheduled: Item[];          // already planned for `date`
    due: Item[];                // due on `date` but not scheduled yet
  };
  inbox: Item[];                // captured, untriaged
  backlog: Item[];              // active, no date
};

function byOrder(a: Item, b: Item): number {
  const ao = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const bo = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
  if (ao !== bo) return ao - bo;
  return a.createdAt.localeCompare(b.createdAt);
}

export function getPlan({ date, items, recurrences }: PlanInput): PlanView {
  const live = items.filter((i) => !i.deletedAt);

  const leftovers = live
    .filter((i) => i.status === "active" && !!i.scheduledFor && i.scheduledFor < date)
    .sort((a, b) => a.scheduledFor!.localeCompare(b.scheduledFor!) || byOrder(a, b));

  const scheduled = live
    .filter((i) => i.status === "active" && i.scheduledFor === date)
    .sort(byOrder);

  const due = live.filter(
    (i) => i.status === "active" && i.dueOn === date && !i.scheduledFor
  );

  const dueIds = new Set(due.map((i) => i.id));

  const inbox = live
    .filter((i) => i.status === "inbox")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const backlog = live
    .filter((i) => i.status === "active" && !i.scheduledFor && !dueIds.has(i.id))
    .sort(byOrder);

  return {
    leftovers,
    fixed: {
      recurrences: recurrences.filter((r) => recurrenceAppliesOn(r, date)),
      scheduled,
      due,
    },
    inbox,
    backlog,
  };
}

// ---- Actions: each returns an updated copy of the item ----

function touch(item: Item, now: Timestamp, patch: Partial<Item>): Item {
  return { ...item, ...patch, updatedAt: now };
}

/** Pick an item for a day. Also triages it out of the inbox. */
export function scheduleItem(
  item: Item,
  date: ISODate,
  now: Timestamp,
  time?: ISOTime
): Item {
  return touch(item, now, {
    status: "active",
    scheduledFor: date,
    scheduledTime: time,
    sortOrder: undefined,
  });
}

/** Leftover action: "move to tomorrow". Same as scheduling it again. */
export const moveToDate = scheduleItem;

/** Leftover action: "back to backlog". Keeps the item, removes the date. */
export function sendToBacklog(item: Item, now: Timestamp): Item {
  return touch(item, now, {
    status: "active",
    scheduledFor: undefined,
    scheduledTime: undefined,
    sortOrder: undefined,
  });
}

/** Leftover action: "drop". Archives instead of deleting. */
export function dropItem(item: Item, now: Timestamp): Item {
  return touch(item, now, {
    status: "archived",
    scheduledFor: undefined,
    scheduledTime: undefined,
    sortOrder: undefined,
  });
}

/** Soft-delete an item. */
export function deleteItem(item: Item, now: Timestamp): Item {
  return touch(item, now, { deletedAt: now });
}

/** The arrange step: given items in the order you want, assign sortOrder. */
export function arrangeDay(ordered: Item[], now: Timestamp): Item[] {
  return ordered.map((item, index) => touch(item, now, { sortOrder: index }));
}

/** Set or clear the time of a planned item. */
export function setItemTime(item: Item, time: ISOTime | undefined, now: Timestamp): Item {
  return touch(item, now, { scheduledTime: time });
}

/** Set or clear an item's deadline. */
export function setItemDue(item: Item, due: ISODate | undefined, now: Timestamp): Item {
  return touch(item, now, { dueOn: due });
}

/** Set or clear the time of an item's deadline. */
export function setItemDueTime(item: Item, time: ISOTime | undefined, now: Timestamp): Item {
  if (time !== undefined && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Use a time like 15:30");
  }
  if (time !== undefined && !item.dueOn) {
    throw new Error("Set a deadline date first");
  }
  return touch(item, now, { dueTime: time });
}

/** Set or clear an item's priority. */
export function setItemPriority(item: Item, priority: Priority | undefined, now: Timestamp): Item {
  return touch(item, now, { priority });
}

/** Set or clear a single-day or multi-day deadline. */
export function setItemDeadline(
  item: Item,
  startOn: ISODate | undefined,
  dueOn: ISODate | undefined,
  now: Timestamp
): Item {
  if (startOn && dueOn && startOn > dueOn) {
    throw new Error("The start can't be after the deadline");
  }
  if (startOn && (!dueOn || startOn === dueOn)) {
    const deadline = dueOn ?? startOn;
    return touch(item, now, {
      startOn: undefined,
      dueOn: deadline,
      dueTime: deadline ? item.dueTime : undefined,
    });
  }
  return touch(item, now, { startOn, dueOn, dueTime: dueOn ? item.dueTime : undefined });
}

/** Set or clear the area of an item. */
export function setItemArea(item: Item, areaId: string | undefined, now: Timestamp): Item {
  return touch(item, now, { areaId });
}

/** Rename an item without changing any of its planning fields. */
export function renameItem(item: Item, text: string, now: Timestamp): Item {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Give the task a name");
  if (trimmed === item.text) return item;
  return touch(item, now, { text: trimmed });
}

/** Moves one entry up (-1) or down (+1). Returns the same list if it can't move. */
export function moveWithin<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const copy = [...list];
  const [moved] = copy.splice(index, 1);
  copy.splice(target, 0, moved!);
  return copy;
}