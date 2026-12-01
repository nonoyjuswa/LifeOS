import type { Area, ISODate, Item } from "./types";
import { addDays } from "./history";

export type CalendarChip = {
  itemId: string;
  areaId?: string;
  label: string;
  color: string;
  done: boolean;
  overdue: boolean;
};

export const monthStart = (date: ISODate): ISODate => `${date.slice(0, 7)}-01`;

export function shiftMonth(start: ISODate, delta: number): ISODate {
  const [year, month] = start.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1 + delta, 1)).toISOString().slice(0, 10);
}

export function monthDays(start: ISODate): ISODate[] {
  const first = monthStart(start);
  const out: ISODate[] = [];
  for (let date = first; date.slice(0, 7) === first.slice(0, 7); date = addDays(date, 1)) {
    out.push(date);
  }
  return out;
}

export function shortLabel(text: string, max = 14): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export function getCalendarMonth(input: {
  items: Item[];
  areas: Area[];
  month: ISODate;
  today: ISODate;
}): Map<ISODate, CalendarChip[]> {
  const start = monthStart(input.month);
  const next = shiftMonth(start, 1);
  const colors = new Map(input.areas.map((area) => [area.id, area.color]));
  const itemsById = new Map(input.items.map((item) => [item.id, item]));
  const byDate = new Map<ISODate, CalendarChip[]>();

  for (const item of input.items) {
    const dueOn = item.dueOn;
    if (
      item.deletedAt || !dueOn || dueOn < start || dueOn >= next ||
      !["active", "inbox", "done"].includes(item.status)
    ) continue;

    const chips = byDate.get(dueOn) ?? [];
    chips.push({
      itemId: item.id,
      areaId: item.areaId,
      label: shortLabel(item.text),
      color: item.areaId ? colors.get(item.areaId) ?? "#8b949e" : "#8b949e",
      done: item.status === "done",
      overdue: item.status !== "done" && dueOn < input.today,
    });
    byDate.set(dueOn, chips);
  }

  for (const chips of byDate.values()) {
    chips.sort((a, b) => Number(a.done) - Number(b.done) ||
      itemsById.get(a.itemId)!.createdAt.localeCompare(itemsById.get(b.itemId)!.createdAt));
  }
  return byDate;
}

export function getDashboardStats(input: {
  items: Item[];
  today: ISODate;
}): { dueNext7: number; doneLast7: number } {
  const through = addDays(input.today, 6);
  const from = addDays(input.today, -6);
  let dueNext7 = 0;
  let doneLast7 = 0;
  for (const item of input.items) {
    if (item.deletedAt) continue;
    if (
      (item.status === "active" || item.status === "inbox") &&
      item.dueOn && item.dueOn >= input.today && item.dueOn <= through
    ) dueNext7 += 1;
    if (item.status === "done" && item.completedOn && item.completedOn >= from &&
      item.completedOn <= input.today) doneLast7 += 1;
  }
  return { dueNext7, doneLast7 };
}
