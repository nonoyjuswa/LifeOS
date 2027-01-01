import { useRef, useState } from "react";
import { exportBackup, importBackup } from "@lifeos/storage";
import { store } from "./store";
import { useLive } from "./useLive";
import { Sync } from "./Sync";

export function Backup() {
  const lastBackup = useLive<string | undefined>(
    () => store.getSetting<string | undefined>("lastBackupAt", undefined),
    undefined
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  async function doExport() {
    setError("");
    setMessage("");
    try {
      const stamp = new Date().toISOString();
      const backup = await exportBackup(store, stamp);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lifeos-backup-${new Date().toLocaleDateString("en-CA")}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      await store.setSetting("lastBackupAt", stamp);
      setMessage("Backup saved. Look in your Downloads folder.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create the backup.");
    }
  }

  async function doImport(file: File | undefined) {
    if (!file) return;
    setError("");
    setMessage("");
    try {
      const result = await importBackup(store, await file.text());
      setMessage(
        `Imported: ${result.added} new, ${result.updated} updated, ${result.skipped} already up to date.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't import that file.");
    } finally {
      if (fileInput.current) fileInput.current.value = ""; // lets you pick the same file again
    }
  }

  return (
    <section>
      <h2>Backup</h2>

      <Sync />

      <div className="card">
        <h4>Export</h4>
        <p className="meta">
          Saves everything (tasks, repeating things, history) as one file.
          {lastBackup
            ? ` Last backup: ${new Date(lastBackup).toLocaleString()}.`
            : " You haven't made a backup yet."}
        </p>
        <div className="actions">
          <button onClick={() => void doExport()}>Export backup</button>
        </div>
      </div>

      <div className="card">
        <h4>Import</h4>
        <p className="meta">
          Adds what's in a backup file to this device. It never deletes anything, and it
          never overwrites something you've changed more recently.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void doImport(e.target.files?.[0])}
        />
      </div>

      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}