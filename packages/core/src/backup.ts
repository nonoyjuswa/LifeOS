import type {
  Completion, Goal, Item, JournalEntry, Project, Recurrence, Timestamp, Area, Concern, TaskDoc, WorkSession,
} from "./types";

export const BACKUP_FORMAT = "lifeos-backup";
export const BACKUP_VERSION = 1;

export type BackupData = {
  items: Item[];
  recurrences: Recurrence[];
  completions: Completion[];
  projects: Project[];
  goals: Goal[];
  journal: JournalEntry[];
  areas: Area[];
  concerns: Concern[];
  docs: TaskDoc[];
  sessions: WorkSession[];
};
export type BackupTable = keyof BackupData;

export const BACKUP_TABLES: BackupTable[] = [
  "items", "recurrences", "completions", "projects", "goals", "journal", "areas", "concerns", "docs", "sessions",
];

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: Timestamp;
  data: BackupData;
};

export function buildBackup(data: BackupData, exportedAt: Timestamp): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, data };
}

type Row = { id: string; createdAt: string; updatedAt: string };

function isRow(x: unknown): x is Row {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.createdAt === "string" && typeof r.updatedAt === "string";
}

/** Reads a backup file's text. Throws a plain-language error if it can't be trusted. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a valid LifeOS backup (it couldn't be read).");
  }
  const obj = raw as Record<string, unknown> | null;
  if (!obj || typeof obj !== "object" || obj.format !== BACKUP_FORMAT) {
    throw new Error("That file isn't a LifeOS backup.");
  }
  if (typeof obj.version !== "number" || obj.version > BACKUP_VERSION) {
    throw new Error("This backup comes from a newer version of LifeOS. Update the app first.");
  }

  const rawData = (obj.data ?? {}) as Record<string, unknown>;
  const data: Record<BackupTable, unknown[]> = {
    items: [], recurrences: [], completions: [], projects: [], goals: [], journal: [], areas: [], concerns: [], docs: [], sessions: [],
  };
  for (const table of BACKUP_TABLES) {
    const rows = rawData[table] ?? [];
    if (!Array.isArray(rows)) throw new Error(`The backup is damaged: "${table}" isn't a list.`);
    const bad = rows.findIndex((r) => !isRow(r));
    if (bad !== -1) throw new Error(`The backup is damaged: ${table} entry ${bad + 1} is incomplete.`);
    data[table] = rows;
  }

  return {
    format: BACKUP_FORMAT,
    version: obj.version,
    exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : "",
    data: data as unknown as BackupData,
  };
}

export type ImportPlan = {
  write: BackupData; // only what needs saving
  added: number;
  updated: number;
  skipped: number;
};

/**
 * Decides what an import should save. New records are added, a record is replaced only
 * if the backup's copy is newer, and nothing is ever removed.
 */
export function planImport(existing: BackupData, incoming: BackupData): ImportPlan {
  const write: Record<BackupTable, unknown[]> = {
    items: [], recurrences: [], completions: [], projects: [], goals: [], journal: [], areas: [], concerns: [], docs: [], sessions: [],
  };
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const table of BACKUP_TABLES) {
    const have = new Map((existing[table] as Row[]).map((r) => [r.id, r]));
    for (const rec of incoming[table] as Row[]) {
      const current = have.get(rec.id);
      if (!current) {
        write[table].push(rec);
        added += 1;
      } else if (rec.updatedAt > current.updatedAt) {
        write[table].push(rec);
        updated += 1;
      } else {
        skipped += 1;
      }
    }
  }
  return { write: write as unknown as BackupData, added, updated, skipped };
}