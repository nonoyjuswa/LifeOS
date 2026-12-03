import { Dexie, type EntityTable, type Table } from "dexie";
import type {
  Item, Recurrence, Completion, Project, Goal, JournalEntry, SyncEvent, Area, Concern, TaskDoc, WorkSession,
} from "@lifeos/core";

export type Setting = { key: string; value: unknown };

/** When each field of one record was last changed. key = "items:<id>". */
export type ClockRow = { key: string; clocks: Record<string, string> };

export type LifeOSDB = Dexie & {
  items: EntityTable<Item, "id">;
  recurrences: EntityTable<Recurrence, "id">;
  completions: EntityTable<Completion, "id">;
  projects: EntityTable<Project, "id">;
  goals: EntityTable<Goal, "id">;
  journal: EntityTable<JournalEntry, "id">;
  settings: EntityTable<Setting, "key">;
  clocks: EntityTable<ClockRow, "key">;
  events: Table<SyncEvent, [string, number]>; // this device's own change log
  areas: EntityTable<Area, "id">;
  concerns: EntityTable<Concern, "id">;
  docs: EntityTable<TaskDoc, "id">;
  sessions: EntityTable<WorkSession, "id">;
};

export function openDatabase(name = "lifeos"): LifeOSDB {
  const db = new Dexie(name) as LifeOSDB;

  // Only fields you search by are listed. Everything else is stored automatically.
  db.version(1).stores({
    items: "id, status, scheduledFor, dueOn, completedOn, projectId",
    recurrences: "id, projectId, goalId",
    completions: "id, recurrenceId, date",
    projects: "id, goalId, status",
    goals: "id, status",
    journal: "id, date",
    settings: "key",
  });

  // Version 2 adds the sync tables. Existing data is kept, and Dexie upgrades it on next open.
  db.version(2).stores({
    events: "[device+seq], device",
    clocks: "key",
  });

  // Version 3 adds areas. Existing data is untouched.
  db.version(3).stores({
    areas: "id",
  });

  // Version 4 adds concerns without changing existing tables.
  db.version(4).stores({
    concerns: "id",
  });

  // Version 5 adds per-task documents. Existing data is untouched.
  db.version(5).stores({
    docs: "id, itemId",
  });

  // Version 6 adds work sessions. Existing data is untouched.
  db.version(6).stores({
    sessions: "id, itemId, startedOn",
  });

  return db;
}