import type { Remote } from "@lifeos/storage";
import { clearToken, getToken } from "./googleAuth";

type DriveFile = { id: string; name: string };

function offlineError(): Error {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return new Error("You're offline. Reconnect to the internet to sync.");
  }
  return new Error("Couldn't reach Google Drive.");
}

async function authorizedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getToken();
  if (!token) throw new Error("Google sign-in expired. Connect again.");
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw offlineError();

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw offlineError();
  }

  if (response.status === 401) {
    clearToken();
    throw new Error("Google Drive authorization expired. Connect again.");
  }
  if (!response.ok) {
    throw new Error(`Google Drive request failed (${response.status}).`);
  }
  return response;
}

async function listDriveFiles(): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      spaces: "appDataFolder",
      pageSize: "100",
      fields: "nextPageToken,files(id,name)",
      q: "name contains 'events-' and trashed=false",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const response = await authorizedFetch(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`
    );
    const data = await response.json() as { files?: DriveFile[]; nextPageToken?: string };
    if (Array.isArray(data.files)) files.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);

  return files;
}

export function createDriveRemote(): Remote {
  return {
    async list(): Promise<string[]> {
      return (await listDriveFiles()).map((file) => file.name);
    },

    async read(name: string): Promise<string> {
      const file = (await listDriveFiles()).find((candidate) => candidate.name === name);
      if (!file) throw new Error(`Google Drive file not found: ${name}`);
      const response = await authorizedFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`
      );
      return response.text();
    },

    async write(name: string, text: string): Promise<void> {
      const existing = (await listDriveFiles()).find((file) => file.name === name);

      if (existing) {
        await authorizedFetch(
          `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: text,
          }
        );
        return;
      }

      const boundary = `lifeos-${crypto.randomUUID()}`;
      const metadata = JSON.stringify({ name, parents: ["appDataFolder"] });
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`
        + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n`
        + `--${boundary}--`;

      await authorizedFetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
        {
          method: "POST",
          headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
          body,
        }
      );
    },
  };
}
