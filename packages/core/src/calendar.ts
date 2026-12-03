import type { Area, ISODate, ISOTime, Item } from "./types";
import { addDays } from "./history";
import { dayOfWeek } from "./today";

export type CalendarChip = {
  itemId: string;
  areaId?: string;
  label: string;
  text: string;
  time?: ISOTime;
  color: string;
  done: boolean;
  overdue: boolean;
  part: "single" | "start" | "middle" | "end";
};

export type WeekGrid = {
  days: ISODate[];
  allDay: Map<ISODate, CalendarChip[]>;
  timed: Map<ISODate, Map<number, CalendarChip[]>>;
};

export const monthStart = (date: ISODate): ISODate => `${date.slice(0, 7)}-01`;

export function weekStart(date: ISODate): ISODate {
  return addDays(date, -dayOfWeek(date));
}

export function weekDays(date: ISODate): ISODate[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function shiftWeek(date: ISODate, delta: number): ISODate {
  return addDays(weekStart(date), delta * 7);
}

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

export function monthGrid(start: ISODate): { date: ISODate; inMonth: boolean }[] {
  const first = monthStart(start);
  const last = addDays(shiftMonth(first, 1), -1);
  const gridStart = addDays(first, -dayOfWeek(first));
  const out: { date: ISODate; inMonth: boolean }[] = [];
  for (let date = gridStart; ; date = addDays(date, 1)) {
    out.push({ date, inMonth: date.slice(0, 7) === first.slice(0, 7) });
    if (date >= last && dayOfWeek(date) === 6) break;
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
  from?: ISODate;
  to?: ISODate;
}): Map<ISODate, CalendarChip[]> {
  const start = monthStart(input.month);
  const next = shiftMonth(start, 1);
  const from = input.from ?? start;
  const to = input.to ?? addDays(next, -1);
  const colors = new Map(input.areas.map((area) => [area.id, area.color]));
  const itemsById = new Map(input.items.map((item) => [item.id, item]));
  const byDate = new Map<ISODate, CalendarChip[]>();

  for (const item of input.items) {
    const dueOn = item.dueOn;
    if (
      item.deletedAt || !dueOn ||
      !["active", "inbox", "done"].includes(item.status)
    ) continue;

    const fullStart = item.startOn && item.startOn < dueOn ? item.startOn : dueOn;
    if (dueOn < from || fullStart > to) continue;
    const clippedStart = fullStart < from ? from : fullStart;
    const clippedEnd = dueOn > to ? to : dueOn;
    for (let date = clippedStart; date <= clippedEnd; date = addDays(date, 1)) {
      const part = fullStart === dueOn
        ? "single"
        : date === fullStart ? "start" : date === dueOn ? "end" : "middle";
      const chips = byDate.get(date) ?? [];
      chips.push({
        itemId: item.id,
        areaId: item.areaId,
        label: shortLabel(item.text),
        text: item.text.trim(),
        ...(item.dueTime && (part === "single" || part === "end") ? { time: item.dueTime } : {}),
        color: item.areaId ? colors.get(item.areaId) ?? "#8b949e" : "#8b949e",
        done: item.status === "done",
        overdue: item.status !== "done" && dueOn < input.today,
        part,
      });
      byDate.set(date, chips);
    }
  }

  for (const chips of byDate.values()) {
    chips.sort((a, b) =>
      Number(a.part === "single" || a.part === "end") -
        Number(b.part === "single" || b.part === "end") ||
      Number(a.done) - Number(b.done) ||
      Number(a.time !== undefined) - Number(b.time !== undefined) ||
      (a.time ?? "").localeCompare(b.time ?? "") ||
      itemsById.get(a.itemId)!.createdAt.localeCompare(itemsById.get(b.itemId)!.createdAt)
    );
  }
  return byDate;
}

export function getWeekGrid(input: {
  items: Item[];
  areas: Area[];
  date: ISODate;
  today: ISODate;
}): WeekGrid {
  const days = weekDays(input.date);
  const chipsByDay = getCalendarMonth({
    items: input.items,
    areas: input.areas,
    month: input.date,
    today: input.today,
    from: days[0]!,
    to: days[6]!,
  });
  const allDay = new Map<ISODate, CalendarChip[]>();
  const timed = new Map<ISODate, Map<number, CalendarChip[]>>();

  for (const day of days) {
    const dayAllDay: CalendarChip[] = [];
    const dayTimed = new Map<number, CalendarChip[]>();
    for (const chip of chipsByDay.get(day) ?? []) {
      if (chip.time && (chip.part === "single" || chip.part === "end")) {
        const hour = Number(chip.time.slice(0, 2));
        const hourChips = dayTimed.get(hour) ?? [];
        hourChips.push(chip);
        dayTimed.set(hour, hourChips);
      } else {
        dayAllDay.push(chip);
      }
    }
    for (const hourChips of dayTimed.values()) {
      hourChips.sort((a, b) => a.time!.localeCompare(b.time!));
    }
    allDay.set(day, dayAllDay);
    timed.set(day, dayTimed);
  }

  return { days, allDay, timed };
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
