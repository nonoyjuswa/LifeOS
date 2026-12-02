import type { Area, ISODate, Item, Recurrence, Timestamp } from "./types";
import { addDays } from "./history";
import { moveWithin } from "./planning";

export const OVERVIEW_DONE_DAYS = 7;
export const BOX_LIMIT = 6;

export type AreaBox = { area: Area; items: Item[]; open: number; done: number };
export type ArchivedGroup = { area?: Area; items: Item[] };
export type TaskMark = "done" | "today" | "open";

export function getTaskMark(item: Item, today: ISODate): TaskMark {
  if (item.status === "done") return "done";
  if (item.status === "active" && item.scheduledFor === today) return "today";
  return "open";
}

export function splitBoxItems(items: Item[], today: ISODate): { visible: Item[]; folded: Item[] } {
  const isEarlierDone = (item: Item) =>
    item.status === "done" && !!item.completedOn && item.completedOn < today;
  return {
    visible: items.filter((item) => !isEarlierDone(item)),
    folded: items.filter(isEarlierDone),
  };
}

export function isTaskInRange(item: Item, from: ISODate, to: ISODate, today: ISODate): boolean {
  if (item.deletedAt || item.status === "archived") return false;
  if (item.status === "done") {
    return !!item.completedOn && item.completedOn >= from && item.completedOn <= to;
  }
  if (item.status !== "inbox" && item.status !== "active") return false;

  const dueOn = item.dueOn;
  const deadlineOverlaps = !!dueOn && (
    item.startOn && item.startOn <= dueOn
      ? item.startOn <= to && dueOn >= from
      : dueOn >= from && dueOn <= to
  );
  const scheduledInRange = !!item.scheduledFor &&
    item.scheduledFor >= from && item.scheduledFor <= to;
  const overdueThisWeek = !!dueOn && dueOn < from && today >= from && today <= to;
  return deadlineOverlaps || scheduledInRange || overdueThisWeek;
}

export const AREA_COLORS = [
  "#58a6ff", "#39d353", "#d2a8ff", "#f0883e", "#f778ba", "#e3b341", "#22d3ee", "#8b949e",
];

export function sortAreas(areas: Area[]): Area[] {
  return [...areas].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)
  );
}

/** Areas you can file things under. */
export function activeAreas(areas: Area[]): Area[] {
  return sortAreas(areas.filter((a) => !a.deletedAt && !a.archived));
}

export function archivedAreas(areas: Area[]): Area[] {
  return sortAreas(areas.filter((a) => !a.deletedAt && a.archived));
}

export function sortByUrgency(items: Item[]): Item[] {
  const priorityRank = { high: 0, medium: 1, low: 3 } as const;
  return [...items].sort((a, b) => {
    const aDone = a.status === "done";
    const bDone = b.status === "done";
    if (aDone !== bDone) return aDone ? 1 : -1;

    if (aDone) {
      return (a.completedAt ?? a.createdAt).localeCompare(b.completedAt ?? b.createdAt);
    }

    if (a.dueOn === b.dueOn) {
      const byDueTime = (a.dueTime ?? "24:00").localeCompare(b.dueTime ?? "24:00");
      if (byDueTime) return byDueTime;
    }

    if (a.dueOn && b.dueOn) {
      const byDue = a.dueOn.localeCompare(b.dueOn);
      if (byDue) return byDue;
    } else if (a.dueOn) {
      return -1;
    } else if (b.dueOn) {
      return 1;
    }

    const aPriority = a.priority ? priorityRank[a.priority] : 2;
    const bPriority = b.priority ? priorityRank[b.priority] : 2;
    return aPriority - bPriority || a.createdAt.localeCompare(b.createdAt);
  });
}

export function getAreaOverview(
  input: { areas: Area[]; items: Item[]; today: ISODate; range?: { from: ISODate; to: ISODate } },
  doneDays = OVERVIEW_DONE_DAYS
): AreaBox[] {
  const firstDoneDate = addDays(input.today, 1 - doneDays);
  return activeAreas(input.areas).map((area) => {
    const items = input.items
      .filter((item) => {
        if (item.deletedAt || item.areaId !== area.id) return false;
        if (input.range) {
          return isTaskInRange(item, input.range.from, input.range.to, input.today);
        }
        if (item.status === "done") {
          return !!item.completedOn && item.completedOn >= firstDoneDate;
        }
        return item.status === "inbox" || item.status === "active";
      });
    const sortedItems = sortByUrgency(items);
    const done = items.filter((item) => item.status === "done").length;
    return { area, items: sortedItems, open: items.length - done, done };
  });
}

export function getArchivedTasks(input: { areas: Area[]; items: Item[] }): ArchivedGroup[] {
  const archivedItems = input.items.filter((item) => item.status === "archived" && !item.deletedAt);
  const areas = sortAreas(input.areas.filter((area) => !area.deletedAt));
  const groups: ArchivedGroup[] = areas
    .map((area) => ({
      area,
      items: archivedItems
        .filter((item) => item.areaId === area.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    }))
    .filter((group) => group.items.length > 0);
  const knownAreaIds = new Set(areas.map((area) => area.id));
  const ungrouped = archivedItems
    .filter((item) => !item.areaId || !knownAreaIds.has(item.areaId))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (ungrouped.length > 0) groups.push({ items: ungrouped });
  return groups;
}

function checkName(name: string, areas: Area[], selfId?: string): string {
  const clean = name.trim();
  if (!clean) throw new Error("Give the area a name");
  const clash = areas.find(
    (a) => !a.deletedAt && a.id !== selfId && a.name.toLowerCase() === clean.toLowerCase()
  );
  if (clash) {
    throw new Error(
      clash.archived
        ? `"${clean}" already exists but is archived. Restore it instead.`
        : `"${clean}" already exists`
    );
  }
  return clean;
}

export function createArea(
  name: string,
  color: string,
  areas: Area[],
  now: Timestamp,
  id: string = crypto.randomUUID()
): Area {
  const clean = checkName(name, areas);
  const next = Math.max(-1, ...areas.map((a) => a.sortOrder)) + 1;
  return { id, name: clean, color, sortOrder: next, archived: false, createdAt: now, updatedAt: now };
}

export function renameArea(area: Area, name: string, areas: Area[], now: Timestamp): Area {
  return { ...area, name: checkName(name, areas, area.id), updatedAt: now };
}

export function recolorArea(area: Area, color: string, now: Timestamp): Area {
  return { ...area, color, updatedAt: now };
}

/** Moves an active area and returns only areas whose position changed. */
export function moveArea(active: Area[], from: number, to: number, now: Timestamp): Area[] {
  if (
    from === to ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    from >= active.length ||
    to < 0 ||
    to >= active.length
  ) return [];

  const reordered = [...active];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved!);
  const previousOrder = new Map(active.map((area) => [area.id, area.sortOrder]));

  return reordered
    .map((area, index) => ({ ...area, sortOrder: index, updatedAt: now }))
    .filter((area) => previousOrder.get(area.id) !== area.sortOrder);
}

/** Hides an area from pickers. Tasks and history keep their label. */
export function archiveArea(area: Area, now: Timestamp): Area {
  return { ...area, archived: true, updatedAt: now };
}

export function restoreArea(area: Area, now: Timestamp): Area {
  return { ...area, archived: false, updatedAt: now };
}

/** Moves one active area up or down. Returns only the areas whose position changed. */
export function reorderAreas(active: Area[], index: number, delta: -1 | 1, now: Timestamp): Area[] {
  const before = new Map(active.map((a) => [a.id, a.sortOrder]));
  return moveWithin(active, index, delta)
    .map((a, i) => ({ ...a, sortOrder: i, updatedAt: now }))
    .filter((a) => before.get(a.id) !== a.sortOrder);
}

// ---- Converting the old fixed categories ----

const LEGACY_COLORS: Record<string, string> = {
  Health: "#39d353",
  Skills: "#58a6ff",
  Money: "#d2a8ff",
};

export const legacyAreaId = (category: string) => `area-legacy-${category.toLowerCase()}`;

/**
 * Turns the old Health/Skills/Money categories into areas. Reuses an existing area
 * (by id, then by name) before creating one. Running it again changes nothing.
 */
export function planCategoryMigration(
  recurrences: Recurrence[],
  areas: Area[],
  now: Timestamp
): { areas: Area[]; recurrences: Recurrence[] } {
  const byId = new Map(areas.map((a) => [a.id, a]));
  const byName = new Map(
    areas.filter((a) => !a.deletedAt).map((a) => [a.name.toLowerCase(), a])
  );
  let nextOrder = Math.max(-1, ...areas.map((a) => a.sortOrder)) + 1;

  const newAreas: Area[] = [];
  const updated: Recurrence[] = [];

  for (const rec of recurrences) {
    if (!rec.category || rec.areaId) continue;

    let area = byId.get(legacyAreaId(rec.category)) ?? byName.get(rec.category.toLowerCase());
    if (!area) {
      area = {
        id: legacyAreaId(rec.category),
        name: rec.category,
        color: LEGACY_COLORS[rec.category] ?? "#8b949e",
        sortOrder: nextOrder++,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      byId.set(area.id, area);
      byName.set(area.name.toLowerCase(), area);
      newAreas.push(area);
    }
    updated.push({ ...rec, areaId: area.id, category: undefined, updatedAt: now });
  }
  return { areas: newAreas, recurrences: updated };
}