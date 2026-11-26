import { buildBackup, parseBackup, planImport, BACKUP_TABLES, type Backup } from "@lifeos/core";
import type { Store } from "./store";

export async function exportBackup(
  store: Store,
  exportedAt: string = new Date().toISOString()
): Promise<Backup> {
  return buildBackup(await store.snapshot(), exportedAt);
}

/** Merges a backup file into the app. Throws, changing nothing, if the file can't be trusted. */
export async function importBackup(store: Store, text: string) {
  const backup = parseBackup(text); // validates everything before anything is written
  const plan = planImport(await store.snapshot(), backup.data);
  for (const table of BACKUP_TABLES) {
    await store.putMany(table, plan.write[table] as never);
  }
  return { added: plan.added, updated: plan.updated, skipped: plan.skipped };
}