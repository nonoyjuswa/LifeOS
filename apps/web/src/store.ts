import { openDatabase, Store } from "@lifeos/storage";

export const db = openDatabase();
export const store = new Store(db);

// Gives old records a sync history, then converts the old categories into areas.
void store.backfill()
  .then(() => store.migrateCategories())
  .catch((e) => console.error("startup migration failed", e));