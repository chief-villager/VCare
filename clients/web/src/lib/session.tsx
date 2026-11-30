import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { isRefusal, renewSession, toProblem, type ApiProblem, type components } from "@vcare/api";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useApi, type Api, type ApiClient } from "./api";
import { isSignOutOwed, logOut, logoutFinished, setSignOutOwed } from "./logout";

export type Me = components["schemas"]["MeResponse"];

/**
 * "unavailable" means the API couldn't be reached to find out, which is not the same as signed
 * out. "signOutOwed" means the last sign-out never reached the API, which still has to clear the
 * session's cookie, so nobody can be signed in until it has.
 */
export type SessionStatus = "loading" | "signedOut" | "signedIn" | "unavailable" | "signOutOwed";

export interface Session {
  status: SessionStatus;
  /** Who is signed in, and their care home. Null unless signed in. */
  me: Me | null;
  /** Signs in and loads who that is. Gives the problem if either fails, or null. */
  signIn: (userName: string, password: string) => Promise<ApiProblem | null>;
  signOut: () => Promise<void>;
  /** After "unavailable" or "signOutOwed", tries again to find out whether anyone is signed in. */
  retry: () => void;
}

export const meQueryKey = ["me"] as const;

export const isAdmin = (me: Me) => me.role.toLowerCase() === "admin";

function meQuery(client: ApiClient, queryClient: QueryClient, signOut: () => Promise<void>) {
  return queryOptions({
    queryKey: meQueryKey,
    queryFn: async () => {
      const { data, response } = await client.GET("/api/me");
      if (data !== undefined) {
        // Someone else's session now (signed in in another tab): forget everything of the last
        // person's before anything of theirs, or this person's, is shown.
        const held = queryClient.getQueryData<Me>(meQueryKey);
        if (held !== undefined && held.staffId !== data.staffId) {
          queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== meQueryKey[0] });
        }
        return data;
      }
      // Refused, even after the client renewed the session for a 401: sign out, which tells the
      // API too. Only an outage (no answer, a 429 or a 5xx) leaves the session alone.
      if (isRefusal(response.status)) void signOut();
      throw new Error(`Loading who is signed in failed with status ${response.status}`);
    },
    // It changes rarely, and the page that changes the home refreshes it.
    staleTime: 5 * 60_000,
    // "Try again" retries. Retrying by itself would only keep the person waiting longer.
    retry: false,
  });
}

type Start = "renewing" | "done" | "failed" | "signOutOwed";

/**
 * How the app starts: a reload loses the access token, which lives only in memory, so it swaps
 * the refresh cookie for a new one. A sign-out still owed goes first, and until the API has heard
 * of it nothing is refreshed, or the next person would be signed in as the last.
 */
async function startUp({ client, session, baseUrl, lock }: Api): Promise<Start> {
  if (isSignOutOwed() && !(await logOut(client))) return "signOutOwed";
  await renewSession(session, baseUrl, lock);
  return "done";
}

const SessionContext = createContext<Session | null>(null);

/** Finds out on mount whether anyone is signed in, and keeps track of who. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const { client, session, baseUrl, lock, tabs } = api;
  const queryClient = useQueryClient();
  const subscribe = useCallback((onChange: () => void) => session.subscribe(onChange), [session]);
  const token = useSyncExternalStore(subscribe, () => session.getAccessToken());

  // Mounting twice shares the one renewal.
  const [start, setStart] = useState<Start>("renewing");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    startUp(api).then(
      (started) => {
        if (current) setStart(started);
      },
      // An outage, or too many requests: the session may still be good, so don't sign out.
      () => {
        if (current) setStart("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [api, attempt]);

  // The session belongs to the whole browser, which shares its refresh cookie, so this tab and
  // the others keep each other up to date.
  useEffect(() => {
    let held = session.getAccessToken();
    let toldByAnotherTab = false;
    const stopWatching = session.subscribe(() => {
      const before = held;
      held = session.getAccessToken();
      if (held === null && before !== null) {
        // The session has ended (signed out, timed out, or ended by the API). Forget everything
        // fetched under it, as office computers are shared, and tell the other tabs.
        queryClient.clear();
        if (!toldByAnotherTab) tabs.post({ type: "signed-out" });
      } else if (held !== null && before !== null && held !== before) {
        // Renewed. The cookie may now be someone else's, so find out who before going on.
        void queryClient.invalidateQueries({ queryKey: meQueryKey });
      }
    });
    const stopHearing = tabs.listen((message) => {
      if (message.type === "signed-out") {
        // That tab has already told the API, so this one only forgets.
        toldByAnotherTab = true;
        session.setAccessToken(null);
        toldByAnotherTab = false;
      } else if (message.type === "signed-in") {
        // A token of this tab's own, for whoever it is now. An outage leaves things as they are.
        renewSession(session, baseUrl, lock).catch(() => undefined);
      }
    });
    return () => {
      stopWatching();
      stopHearing();
    };
  }, [session, queryClient, tabs, baseUrl, lock]);

  const signOut = useCallback(async () => {
    // Only the API can clear the refresh cookie. If it can't be told now, the sign-out is owed,
    // and the next start makes it before anything else.
    const loggedOut = logOut(client);
    // This tab is signed out now, whatever the API says or however long it takes to say it.
    session.setAccessToken(null);
    await loggedOut;
  }, [client, session]);

  const me = useQuery({
    ...meQuery(client, queryClient, signOut),
    enabled: start === "done" && token !== null,
  });

  let status: SessionStatus;
  if (start === "renewing") status = "loading";
  else if (start === "failed") status = "unavailable";
  else if (start === "signOutOwed") status = "signOutOwed";
  else if (token === null) status = "signedOut";
  else if (me.data !== undefined) status = "signedIn";
  else if (me.isError && !me.isFetching) status = "unavailable";
  else status = "loading";

  const signIn = useCallback(
    async (userName: string, password: string): Promise<ApiProblem | null> => {
      // A logout still on its way would clear the cookie that this sign-in is about to get.
      await logoutFinished(client);
      try {
        const login = await client.POST("/api/auth/login", { body: { userName, password } });
        if (login.data === undefined) return toProblem(login.response.status, login.error);
        const { accessToken } = login.data;
        // The login's cookie has replaced the one a sign-out was owed for.
        setSignOutOwed(false);

        // Who it is comes before the token is stored, so the app goes straight from signed out
        // to signed in and the sign-in page stays on screen until then.
        const who = await client.GET("/api/me", { headers: { Authorization: `Bearer ${accessToken}` } });
        if (who.data === undefined) return toProblem(who.response.status, who.error);
        queryClient.setQueryData(meQueryKey, who.data);
        session.setAccessToken(accessToken);
        tabs.post({ type: "signed-in" });
        return null;
      } catch {
        // The request never got an answer.
        return toProblem(0, null);
      }
    },
    [client, session, queryClient, tabs],
  );

  const retry = useCallback(() => {
    if (start === "failed" || start === "signOutOwed") {
      setStart("renewing");
      setAttempt((n) => n + 1);
    } else {
      void queryClient.refetchQueries({ queryKey: meQueryKey });
    }
  }, [start, queryClient]);

  const signedInAs = status === "signedIn" ? (me.data ?? null) : null;
  const value = useMemo(
    () => ({ status, me: signedInAs, signIn, signOut, retry }),
    [status, signedInAs, signIn, signOut, retry],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (session === null) throw new Error("useSession needs a SessionProvider above it");
  return session;
}

/** Who is signed in, for the pages inside the signed-in frame, which renders only when someone is. */
export function useMe(): Me {
  const { me } = useSession();
  if (me === null) throw new Error("useMe is only for pages inside the signed-in frame");
  return me;
}
