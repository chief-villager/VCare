import createClient, { type Client } from "openapi-fetch";
import { browserLock, type LockFn } from "./lock";
import type { paths } from "./schema";
import { renew, WEB_CLIENT_HEADER, type SessionStore } from "./session";

interface ApiClientOptions {
  /** Where the API is. Empty, the default, means the page's own origin. */
  baseUrl?: string;
  session: SessionStore;
  lock?: LockFn;
  /** Called when the session has ended and the person must sign in again. */
  onSignedOut?: () => void;
}

// Sign-in, refresh and sign-out answer 401 for a reason of their own, which a refresh can't fix.
const isAuthRoute = (schemaPath: string) => schemaPath.startsWith("/api/auth/");

const bearer = (token: string) => `Bearer ${token}`;

/**
 * A typed client for the API. It sends the access token from `session` and, when a request
 * comes back 401, refreshes the session once and sends the request once more.
 */
export function createApiClient({
  baseUrl = "",
  session,
  lock = browserLock,
  onSignedOut,
}: ApiClientOptions): Client<paths> {
  const client = createClient<paths>({ baseUrl, credentials: "same-origin" });

  // A request's body can only be sent once, so each request keeps a copy, and the token it
  // went with, until its response arrives. They're keyed by openapi-fetch's id for the
  // request, so requests in flight together keep their own.
  const sent = new Map<string, { copy: Request; token: string | null }>();

  // Requests that fail together wait on one renewal, so `onSignedOut` hears once that the
  // session ended. The renewal itself is the session's, shared with `renewSession`.
  let renewing: Promise<string | null> | null = null;
  function renewed(): Promise<string | null> {
    renewing ??= renew(session, baseUrl, lock)
      .then(({ token, ended }) => {
        if (ended) onSignedOut?.();
        return token;
      })
      .finally(() => {
        renewing = null;
      });
    return renewing;
  }

  // The token to retry with, or null to give up and return the 401.
  function renewedToken(sentWith: string | null): Promise<string | null> {
    // Another request has already refreshed since this one left, or the person signed out.
    if (session.getAccessToken() !== sentWith) return Promise.resolve(session.getAccessToken());
    return renewed();
  }

  client.use({
    onRequest({ request, schemaPath, id }) {
      request.headers.set(WEB_CLIENT_HEADER.name, WEB_CLIENT_HEADER.value);
      const token = session.getAccessToken();
      if (token !== null) request.headers.set("Authorization", bearer(token));
      if (!isAuthRoute(schemaPath)) sent.set(id, { copy: request.clone(), token });
      return request;
    },

    async onResponse({ response, id, options }) {
      const request = sent.get(id);
      sent.delete(id);
      if (request === undefined || response.status !== 401) return undefined;

      const token = await renewedToken(request.token);
      if (token === null) return undefined;

      request.copy.headers.set("Authorization", bearer(token));
      // Called on its own: a browser's fetch throws "Illegal invocation" when called as a
      // method of `options`.
      const { fetch } = options;
      return fetch(request.copy);
    },

    onError({ id }) {
      sent.delete(id);
    },
  });

  return client;
}
