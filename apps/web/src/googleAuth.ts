interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken(options?: { prompt?: "consent" | "" }): void;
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
      pendingRequest = undefined;
      window.clearTimeout(request.timeout);

      if (response.error) {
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
        request.reject(new Error("Google sign-in didn't return an access token."));
        return;
      }

      accessToken = response.access_token;
      expiresAt = Date.now() + (response.expires_in ?? 3600) * 1000;
      request.resolve(accessToken);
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
    tokenClient?.requestAccessToken({ prompt: "consent" });
  });
}

export function disconnect(): void {
  const token = accessToken;
  accessToken = undefined;
  expiresAt = 0;
  pendingRequest = undefined;
  if (token && window.google?.accounts.oauth2) {
    window.google.accounts.oauth2.revoke(token);
  }
}

export function getToken(): string | undefined {
  if (!accessToken) return undefined;
  if (Date.now() >= expiresAt) {
    accessToken = undefined;
    expiresAt = 0;
    return undefined;
  }
  return accessToken;
}
