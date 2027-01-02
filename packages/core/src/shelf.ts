import { getChecklistProgress } from "./doc";
import { workedMs } from "./session";
import type { ChecklistProgress } from "./doc";
import type { Item, TaskDoc, WorkSession } from "./types";

export type ShelfBook = {
  item: Item;
  completedOn: string;
  checklist: ChecklistProgress;
  workedMs: number;
  height: number;
  width: number;
};

export type ShelfMonth = {
  year: number;
  month: number;
  total: number;
  books: ShelfBook[];
};

export type ShelfYear = {
  year: number;
  total: number;
  years: number[];
  months: ShelfMonth[];
};

function completionDate(date: string | undefined): { year: number; month: number } | undefined {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return undefined;
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

function stableHash(id: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}

function dimensions(id: string, checklistTotal: number, workMs: number): { height: number; width: number } {
  const hash = stableHash(id);
  const height = 112 + hash % 37;
  const baseWidth = 34 + (hash >>> 8) % 15;
  const checklistWidth = Math.min(checklistTotal, 20) * 1.2;
  const workWidth = Math.min(workMs / 3_600_000, 24) * 1.5;
  const width = Math.max(32, Math.min(92, Math.round(baseWidth + checklistWidth + workWidth)));
  return { height, width };
}

function finishOrder(item: Item): number {
  const completedAt = item.completedAt ? Date.parse(item.completedAt) : Number.NaN;
  if (Number.isFinite(completedAt)) return completedAt;
  return item.completedOn ? Date.parse(`${item.completedOn}T12:00:00.000Z`) : 0;
}

export function buildShelf(input: {
  items: Item[];
  docs: TaskDoc[];
  sessions: WorkSession[];
  year?: number;
  nowMs: number;
}): ShelfYear {
  const completed = input.items.flatMap((item) => {
    const completedOn = item.completedOn;
    if (item.deletedAt || item.status !== "done" || !completedOn) return [];
    const date = completionDate(completedOn);
    return date ? [{ item, completedOn, ...date }] : [];
  });
  const years = [...new Set(completed.map(({ year }) => year))].sort((a, b) => b - a);
  const year = input.year ?? years[0] ?? 0;
  const progress = getChecklistProgress(input.docs);
  const months = Array.from({ length: 12 }, (_, index): ShelfMonth => {
    const month = 12 - index;
    const books = completed
      .filter((entry) => entry.year === year && entry.month === month)
      .map(({ item, completedOn }) => {
        const checklist = progress.get(item.id) ?? { done: 0, total: 0 };
        const time = workedMs(input.sessions, item.id, input.nowMs);
        return {
          item,
          completedOn,
          checklist,
          workedMs: time,
          ...dimensions(item.id, checklist.total, time),
        };
      })
      .sort((a, b) => finishOrder(a.item) - finishOrder(b.item) || a.item.id.localeCompare(b.item.id));
    return { year, month, total: books.length, books };
  });

  return {
    year,
    total: months.reduce((sum, month) => sum + month.total, 0),
    years,
    months,
  };
}
