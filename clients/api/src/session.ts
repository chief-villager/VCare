import type { LockFn } from "./lock";
import { isRefusal } from "./problem";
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
 * (a 4xx other than 429: no cookie, or one that has expired or been revoked), so the person must
 * sign in again. No answer within 10 seconds, a 429 or a 5xx throws: the session may still be
 * good.
 */
export function refreshAccessToken(baseUrl: string, lock: LockFn): Promise<string | null> {
  refreshing ??= lock(REFRESH_LOCK, () => postRefresh(baseUrl)).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// A refresh with no answer by then counts as no answer at all, and lets go of the lock that
// every tab's refresh waits on.
const REFRESH_TIMEOUT_MS = 10_000;

async function postRefresh(baseUrl: string): Promise<string | null> {
  const response = await fetch(`${baseUrl}/api/auth/refresh`, {
    method: "POST",
    headers: { [WEB_CLIENT_HEADER.name]: WEB_CLIENT_HEADER.value },
    credentials: "same-origin",
    signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
  });
  if (isRefusal(response.status)) return null;
  if (!response.ok) throw new Error(`Refreshing the session failed with status ${response.status}`);
  const body = (await response.json()) as components["schemas"]["LoginResponse"];
  return body.accessToken;
}

/** What renewing a session did. */
export interface Renewal {
  /** The token the session now holds because of this renewal, or null when it holds none from it. */
  token: string | null;
  /** True when the API refused the refresh, so this renewal ended the session. */
  ended: boolean;
}

// Each session's renewal in flight. It's let go only once the token is stored, so a 401 that
// comes back in between joins this renewal instead of starting a second, needless refresh.
const renewals = new WeakMap<SessionStore, Promise<Renewal>>();

/**
 * Refreshes the session and stores what the refresh gives, all in one flight that every caller
 * for this session shares. Used by `renewSession` and by the client's 401 path.
 */
export function renew(session: SessionStore, baseUrl: string, lock: LockFn): Promise<Renewal> {
  const inFlight = renewals.get(session);
  if (inFlight !== undefined) return inFlight;

  const startedWith = session.getAccessToken();
  const renewal = refreshAccessToken(baseUrl, lock)
    .then((token): Renewal => {
      // The person signed out, or in, while the refresh ran. Never bring back a session that
      // has ended, and never replace a newer one.
      if (session.getAccessToken() !== startedWith) return { token: null, ended: false };
      session.setAccessToken(token);
      return { token, ended: token === null };
    })
    .finally(() => renewals.delete(session));
  renewals.set(session, renewal);
  return renewal;
}

/**
 * Swaps the refresh cookie for a new access token and stores it in `session`, or clears the
 * session when the API refuses (see `refreshAccessToken`). Gives the stored token, or null.
 * Any other failure throws and leaves the session as it was.
 */
export function renewSession(session: SessionStore, baseUrl: string, lock: LockFn): Promise<string | null> {
  return renew(session, baseUrl, lock).then(({ token }) => token);
}
