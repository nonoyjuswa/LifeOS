import { exportBackup, syncWithRemote } from "@lifeos/storage";
import { connect, getToken } from "./googleAuth";
import { createDriveRemote } from "./driveRemote";
import { downloadText } from "./download";
import { store } from "./store";

export type AutoSyncState = {
  needsTap: boolean;
  offline: boolean;
  error?: string;
};

export class AutoSyncCoordinator {
  private running = false;
  private pending = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private sync: () => Promise<void>,
    private delayMs = 10_000
  ) {}

  localChanged(): void {
    if (this.running) {
      this.pending = true;
      return;
    }
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runNow();
    }, this.delayMs);
  }

  async runNow(): Promise<void> {
    if (this.running) {
      this.pending = true;
      return;
    }

    this.running = true;
    this.pending = false;
    try {
      await this.sync();
    } finally {
      this.running = false;
      if (this.pending) {
        this.pending = false;
        void this.runNow();
      }
    }
  }

  stop(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
}

let started = false;
let state: AutoSyncState = { needsTap: false, offline: false };
const listeners = new Set<(state: AutoSyncState) => void>();

function publish(next: AutoSyncState): void {
  state = next;
  for (const listener of listeners) listener(state);
}

export function subscribeAutoSync(listener: (state: AutoSyncState) => void): () => void {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
}

export async function runSyncCore(): Promise<{
  received: number;
  sent: number;
  damaged: string[];
  errors: string[];
  lastSync: string;
}> {
  if (navigator.onLine === false) throw new Error("You're offline. Reconnect to the internet to sync.");
  if (!getToken()) throw new Error("Google sign-in expired. Tap to sync.");

  const firstBackupDone = await store.getSetting("driveFirstSyncBackupDone", false);
  if (!firstBackupDone) {
    const stamp = new Date().toISOString();
    const backup = await exportBackup(store, stamp);
    downloadText(
      `lifeos-pre-sync-backup-${stamp.slice(0, 10)}.json`,
      JSON.stringify(backup, null, 2),
      "application/json"
    );
    await store.setSetting("driveFirstSyncBackupDone", true);
  }

  const result = await syncWithRemote(store, createDriveRemote());
  const stamp = new Date().toISOString();
  await store.setSetting("driveLastSyncAt", stamp);
  await store.setSetting("driveLastSyncReceived", result.received);
  await store.setSetting("driveLastSyncSent", result.sent);
  await store.setSetting("driveConnected", true);
  return {
    received: result.received,
    sent: result.sent,
    damaged: result.damaged,
    errors: result.errors,
    lastSync: stamp,
  };
}

let coordinator: AutoSyncCoordinator | undefined;
let interval: number | undefined;

async function performAutoSync(): Promise<void> {
  try {
    publish({ needsTap: false, offline: navigator.onLine === false });
    await runSyncCore();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't sync.";
    publish({
      needsTap: message.includes("expired") || message.includes("Tap to sync"),
      offline: navigator.onLine === false,
      error: message,
    });
  }
}

export function startAutoSync(): void {
  if (started) return;
  started = true;
  coordinator = new AutoSyncCoordinator(() => performAutoSync());

  const putMany = store.putMany.bind(store);
  store.putMany = (async (...args: Parameters<typeof store.putMany>) => {
    await putMany(...args);
    coordinator?.localChanged();
  }) as typeof store.putMany;

  void store.getSetting("driveConnected", false).then((connected) => {
    if (connected) void coordinator?.runNow();
  });

  window.addEventListener("online", () => void coordinator?.runNow());
  window.addEventListener("offline", () => publish({ needsTap: false, offline: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void coordinator?.runNow();
  });
  interval = window.setInterval(() => {
    if (document.visibilityState === "visible") void coordinator?.runNow();
  }, 5 * 60 * 1000);
}

export async function tapToSync(): Promise<void> {
  if (navigator.onLine === false) {
    publish({ needsTap: true, offline: true, error: "You're offline." });
    return;
  }
  await connect();
  await performAutoSync();
}
