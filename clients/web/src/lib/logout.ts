import type { ApiClient } from "./api";

// Only the API can clear the HttpOnly refresh cookie. Until it has, a reload would sign the last
// person back in, so this records that a sign-out is still owed. It holds no token.
const owedKey = "vcare.signOutOwed";

// A logout with no answer by then may never have arrived, so it's owed.
const logoutTimeoutMs = 10_000;

/** Whether a sign-out never reached the API, which must hear of it before the session is refreshed. */
export function isSignOutOwed(): boolean {
  try {
    return localStorage.getItem(owedKey) !== null;
  } catch {
    // Storage is blocked, so nothing could have been recorded.
    return false;
  }
}

/** Records whether a sign-out is owed. Signing in replaces the cookie, which pays one off. */
export function setSignOutOwed(owed: boolean): void {
  try {
    if (owed) localStorage.setItem(owedKey, "1");
    else localStorage.removeItem(owedKey);
  } catch {
    // Storage is blocked. There's nowhere else to keep it that a reload would still find.
  }
}

// Each client's logout still on its way, if any.
const inFlight = new WeakMap<ApiClient, Promise<boolean>>();

/**
 * Asks the API to end the session and clear its refresh cookie, and gives whether it did. Only a
 * 204 says so: no answer within 10 seconds, a 429 or a 5xx leaves a sign-out owed.
 */
export function logOut(client: ApiClient): Promise<boolean> {
  const loggedOut = postLogout(client).finally(() => {
    if (inFlight.get(client) === loggedOut) inFlight.delete(client);
  });
  inFlight.set(client, loggedOut);
  return loggedOut;
}

/** Waits for a logout still on its way, which would clear the cookie a sign-in is about to get. */
export async function logoutFinished(client: ApiClient): Promise<void> {
  await inFlight.get(client);
}

async function postLogout(client: ApiClient): Promise<boolean> {
  let loggedOut = false;
  try {
    const { response } = await client.POST("/api/auth/logout", {
      signal: AbortSignal.timeout(logoutTimeoutMs),
    });
    loggedOut = response.status === 204;
  } catch {
    // No answer, or none in time.
  }
  setSignOutOwed(!loggedOut);
  return loggedOut;
}
