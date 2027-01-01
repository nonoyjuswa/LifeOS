import { useEffect, useState } from "react";
import { connect, disconnect, getToken, load } from "./googleAuth";
import { createDriveRemote } from "./driveRemote";
import { store } from "./store";
import { exportBackup, syncWithRemote } from "@lifeos/storage";
import { downloadText } from "./download";

type SyncStatus = "loading" | "ready" | "connected" | "error";

export function Sync() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const [status, setStatus] = useState<SyncStatus>(clientId ? "loading" : "error");
  const [message, setMessage] = useState(clientId ? "" : "Sync isn't set up");
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [lastSync, setLastSync] = useState<string | undefined>();
  const [received, setReceived] = useState<number | undefined>();
  const [sent, setSent] = useState<number | undefined>();

  useEffect(() => {
    if (!clientId) return;
    void Promise.all([
      store.getSetting("driveConnected", false),
      store.getSetting<string | undefined>("driveLastSyncAt", undefined),
      store.getSetting<number | undefined>("driveLastSyncReceived", undefined),
      store.getSetting<number | undefined>("driveLastSyncSent", undefined),
    ]).then(([savedConnected, savedLastSync, savedReceived, savedSent]) => {
      setConnected(savedConnected);
      setLastSync(savedLastSync);
      setReceived(savedReceived);
      setSent(savedSent);
      if (savedConnected) setStatus("connected");
    });

    void load()
      .then(() => {
        setStatus((current) => current === "connected" ? "connected" : "ready");
      })
      .catch((error: unknown) => {
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "Google sign-in couldn't be loaded.");
      });
  }, [clientId]);

  async function doConnect() {
    setBusy(true);
    setMessage("");
    try {
      if (navigator.onLine === false) {
        throw new Error("You're offline. Connect to the internet to use Google Drive.");
      }

      await connect();
      const token = getToken();
      if (!token) throw new Error("Google sign-in expired. Please connect again.");
      await createDriveRemote().list();

      setStatus("connected");
      setConnected(true);
      setMessage("Connected");
      await store.setSetting("driveConnected", true);
    } catch (error) {
      setStatus("ready");
      setConnected(false);
      setMessage(error instanceof Error ? error.message : "Couldn't connect Google Drive.");
    } finally {
      setBusy(false);
    }
  }

  function doDisconnect() {
    disconnect();
    setConnected(false);
    setStatus("ready");
    setMessage("");
    void store.setSetting("driveConnected", false);
  }

  async function doSync() {
    if (busy) return;
    setBusy(true);
    setMessage("");

    try {
      if (navigator.onLine === false) {
        throw new Error("You're offline. Reconnect to the internet to sync.");
      }

      if (!getToken()) {
        await connect();
      }
      if (!getToken()) throw new Error("Google sign-in expired. Connect again.");

      const firstBackupDone = await store.getSetting("driveFirstSyncBackupDone", false);
      if (!firstBackupDone) {
        try {
          const stamp = new Date().toISOString();
          const backup = await exportBackup(store, stamp);
          downloadText(
            `lifeos-pre-sync-backup-${stamp.slice(0, 10)}.json`,
            JSON.stringify(backup, null, 2),
            "application/json"
          );
        } catch (error) {
          throw new Error(
            error instanceof Error
              ? `Couldn't create the safety backup: ${error.message}`
              : "Couldn't create the safety backup."
          );
        }
        await store.setSetting("driveFirstSyncBackupDone", true);
      }

      const result = await syncWithRemote(store, createDriveRemote());
      const stamp = new Date().toISOString();
      await store.setSetting("driveLastSyncAt", stamp);
      await store.setSetting("driveLastSyncReceived", result.received);
      await store.setSetting("driveLastSyncSent", result.sent);
      await store.setSetting("driveConnected", true);
      setStatus("connected");
      setConnected(true);
      setLastSync(stamp);
      setReceived(result.received);
      setSent(result.sent);
      setMessage(result.errors.length > 0 ? result.errors.join("\n") : "Synced");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't sync with Google Drive.");
    } finally {
      setBusy(false);
    }
  }

  if (!clientId) {
    return (
      <div className="card">
        <h4>Sync</h4>
        <p className="meta">{message}</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h4>Sync</h4>
      {connected || status === "connected" ? (
        <>
          <p className={message && message !== "Synced" && status !== "connected" ? "error" : "ok"}>
            {message || "Connected"}
          </p>
          {lastSync && (
            <p className="meta">
              Last sync: {new Date(lastSync).toLocaleString()}
              {received !== undefined && sent !== undefined ? ` — received ${received}, sent ${sent}` : ""}
            </p>
          )}
          {busy && <p className="meta">Syncing...</p>}
          <div className="actions">
            <button type="button" onClick={() => void doSync()} disabled={busy}>
              Sync now
            </button>
            <button type="button" className="secondary" onClick={doDisconnect}>
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <>
          {message && <p className={status === "error" ? "error" : "meta"}>{message}</p>}
          <div className="actions">
            <button type="button" onClick={() => void doConnect()} disabled={status !== "ready" || busy}>
              {busy ? "Connecting..." : "Connect Google Drive"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
