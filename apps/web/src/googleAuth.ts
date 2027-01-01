interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken(options?: { prompt?: "consent" | ""; hint?: string }): void;
}

interface GoogleTokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: GoogleTokenResponse) => void;
  error_callback?: (error: { type?: string; message?: string }) => void;
}

interface GoogleAccountsOauth2 {
  initTokenClient(config: GoogleTokenClientConfig): GoogleTokenClient;
  revoke(token: string, callback?: (response: { successful?: boolean; error?: string }) => void): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: GoogleAccountsOauth2;
      };
    };
  }
}

const SCRIPT_ID = "google-identity-services";
const SCRIPT_URL = "https://accounts.google.com/gsi/client";
const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

let loadPromise: Promise<void> | undefined;
let tokenClient: GoogleTokenClient | undefined;
let accessToken: string | undefined;
let expiresAt = 0;
const TOKEN_KEY = "lifeos.google.accessToken";
const EXPIRY_KEY = "lifeos.google.expiresAt";
const ACCOUNT_KEY = "lifeos.google.account";

function readString(key: string): string | undefined {
  try {
    return localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
}

function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The app remains usable without browser storage.
  }
}

function removeString(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // The app remains usable without browser storage.
  }
}

const storedToken = readString(TOKEN_KEY);
const storedExpiry = Number(readString(EXPIRY_KEY) || "0");
if (storedToken && storedExpiry > Date.now()) {
  accessToken = storedToken;
  expiresAt = storedExpiry;
} else if (storedToken || storedExpiry) {
  removeString(TOKEN_KEY);
  removeString(EXPIRY_KEY);
}

function savedAccount(): string | undefined {
  return readString(ACCOUNT_KEY);
}
let pendingRequest:
  | {
      resolve: (token: string) => void;
      reject: (error: Error) => void;
      timeout: number;
    }
  | undefined;

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function load(): Promise<void> {
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    if (isOffline()) {
      loadPromise = undefined;
      reject(new Error("You're offline. Google sign-in is unavailable."));
      return;
    }

    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      loadPromise = undefined;
      reject(new Error("Sync isn't set up"));
      return;
    }

    if (window.google?.accounts.oauth2) {
      initialize(clientId);
      resolve();
      return;
    }

    const existing = document.getElementById(SCRIPT_ID);
    const script = existing instanceof HTMLScriptElement
      ? existing
      : document.createElement("script");

    if (!existing) {
      script.id = SCRIPT_ID;
      script.src = SCRIPT_URL;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.onload = () => {
      if (!window.google?.accounts.oauth2) {
        reject(new Error("Couldn't load Google sign-in."));
        return;
      }
      initialize(clientId);
      resolve();
    };
    script.onerror = () => {
      loadPromise = undefined;
      reject(new Error("Couldn't load Google sign-in."));
    };
  });

  return loadPromise;
}

function initialize(clientId: string): void {
  tokenClient = window.google?.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: DRIVE_APPDATA_SCOPE,
    callback: (response) => {
      if (!pendingRequest) return;

      const request = pendingRequest;
      if (response.error) {
        pendingRequest = undefined;
        window.clearTimeout(request.timeout);
        if (response.error === "popup_closed" || response.error === "popup_closed_by_user") {
          request.reject(new Error("Google sign-in window was closed."));
        } else if (response.error === "access_denied") {
          request.reject(new Error("Google Drive access was denied."));
        } else {
          request.reject(new Error(response.error_description || "Google sign-in failed."));
        }
        return;
      }

      if (!response.access_token) {
        pendingRequest = undefined;
        window.clearTimeout(request.timeout);
        request.reject(new Error("Google sign-in didn't return an access token."));
        return;
      }

      void (async () => {
        try {
          const about = await fetch(
            "https://www.googleapis.com/drive/v3/about?fields=user",
            { headers: { Authorization: `Bearer ${response.access_token}` } }
          );
          if (about.status === 401) {
            clearToken();
            throw new Error("Google Drive authorization expired. Connect again.");
          }
          if (!about.ok) throw new Error("Couldn't verify the Google account.");
          const data = await about.json() as { user?: { emailAddress?: string } };
          const email = data.user?.emailAddress?.trim();
          if (!email) throw new Error("Couldn't determine the Google account.");

          const previous = savedAccount();
          if (previous && previous !== email) {
            clearToken();
            window.google?.accounts.oauth2.revoke(response.access_token!);
            throw new Error("This Google account differs from the saved account. Disconnect first.");
          }

          accessToken = response.access_token!;
          expiresAt = Date.now() + (response.expires_in ?? 3600) * 1000;
          writeString(TOKEN_KEY, accessToken);
          writeString(EXPIRY_KEY, String(expiresAt));
          writeString(ACCOUNT_KEY, email);
          pendingRequest = undefined;
          window.clearTimeout(request.timeout);
          request.resolve(accessToken);
        } catch (error) {
          pendingRequest = undefined;
          window.clearTimeout(request.timeout);
          request.reject(error instanceof Error ? error : new Error("Google sign-in failed."));
        }
      })();
    },
    error_callback: (error) => {
      if (!pendingRequest) return;
      const request = pendingRequest;
      pendingRequest = undefined;
      window.clearTimeout(request.timeout);
      const type = error.type?.toLowerCase() || "";
      if (type.includes("popup") || type.includes("closed")) {
        request.reject(new Error("Google sign-in window was closed or blocked."));
      } else {
        request.reject(new Error(error.message || "Google sign-in was blocked or failed."));
      }
    },
  });
}

export function connect(): Promise<string> {
  if (isOffline()) throw new Error("You're offline. Google sign-in is unavailable.");
  if (tokenClient) return requestAccessToken();
  return load().then(() => {
    if (!tokenClient) throw new Error("Google sign-in isn't ready.");
    return requestAccessToken();
  });
}

function requestAccessToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      pendingRequest = undefined;
      reject(new Error("The Google sign-in window was blocked or closed."));
    }, 60_000);

    pendingRequest = { resolve, reject, timeout };
    const hint = savedAccount();
    tokenClient?.requestAccessToken(
      hint ? { prompt: "", hint } : { prompt: "consent" }
    );
  });
}

export function disconnect(): void {
  const token = accessToken;
  clearToken();
  removeString(ACCOUNT_KEY);
  pendingRequest = undefined;
  if (token && window.google?.accounts.oauth2) {
    window.google.accounts.oauth2.revoke(token);
  }
}

export function getToken(): string | undefined {
  if (!accessToken) return undefined;
  if (Date.now() >= expiresAt) {
    clearToken();
    return undefined;
  }
  return accessToken;
}

export function clearToken(): void {
  accessToken = undefined;
  expiresAt = 0;
  removeString(TOKEN_KEY);
  removeString(EXPIRY_KEY);
}
