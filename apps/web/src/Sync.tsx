import { useEffect, useState } from "react";
import { connect, disconnect, getToken, load } from "./googleAuth";

type SyncStatus = "loading" | "ready" | "connected" | "error";

export function Sync() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const [status, setStatus] = useState<SyncStatus>(clientId ? "loading" : "error");
  const [message, setMessage] = useState(clientId ? "" : "Sync isn't set up");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!clientId) return;
    void load()
      .then(() => {
        setStatus("ready");
        setMessage("");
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

      const response = await fetch(
        "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&pageSize=1",
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? "Google Drive authorization expired. Please reconnect."
            : "Couldn't connect to Google Drive."
        );
      }

      setStatus("connected");
      setMessage("Connected");
    } catch (error) {
      setStatus("ready");
      setMessage(error instanceof Error ? error.message : "Couldn't connect Google Drive.");
    } finally {
      setBusy(false);
    }
  }

  function doDisconnect() {
    disconnect();
    setStatus("ready");
    setMessage("");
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
      {status === "connected" ? (
        <>
          <p className="ok">{message}</p>
          <div className="actions">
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
