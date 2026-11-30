import type { LockFn } from "./lock";
import type { components } from "./schema";

/** Holds the access token in memory only: never in storage, and never in a cookie a script can read. */
export interface SessionStore {
  getAccessToken(): string | null;
  setAccessToken(token: string | null): void;
  subscribe(listener: () => void): () => void;
}

export function createSessionStore(): SessionStore {
  let accessToken: string | null = null;
  const listeners = new Set<() => void>();
  return {
    getAccessToken: () => accessToken,
    setAccessToken: (token) => {
      if (token === accessToken) return;
      accessToken = token;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Sent on every request, so the API gives and reads the refresh token as the `vcare_refresh` cookie. */
export const WEB_CLIENT_HEADER = { name: "X-VCare-Client", value: "web" } as const;

export const REFRESH_LOCK = "vcare-session-refresh";

// Refresh rotates the token, and the API treats a token presented twice as stolen and ends
// the session. So a tab never has two refreshes in flight: calls made while one is running
// share it. The Web Lock then keeps tabs from overlapping; one tab's refresh after another's
// is fine, because the browser sends the newest cookie.
let refreshing: Promise<string | null> | null = null;

/**
 * Swaps the `vcare_refresh` cookie for a new access token. Gives null when the API refuses it
 * (401: no cookie, or one that has expired or been revoked), so the person must sign in again.
 * Any other failure throws: the session may still be good.
 */
export function refreshAccessToken(baseUrl: string, lock: LockFn): Promise<string | null> {
  refreshing ??= lock(REFRESH_LOCK, () => postRefresh(baseUrl)).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function postRefresh(baseUrl: string): Promise<string | null> {
  const response = await fetch(`${baseUrl}/api/auth/refresh`, {
    method: "POST",
    headers: { [WEB_CLIENT_HEADER.name]: WEB_CLIENT_HEADER.value },
    credentials: "same-origin",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`Refreshing the session failed with status ${response.status}`);
  const body = (await response.json()) as components["schemas"]["LoginResponse"];
  return body.accessToken;
}
