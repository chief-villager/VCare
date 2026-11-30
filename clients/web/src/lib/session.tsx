import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { renewSession, toProblem, type ApiProblem, type components, type SessionStore } from "@vcare/api";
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
import { useApi, type ApiClient } from "./api";

export type Me = components["schemas"]["MeResponse"];

/** "unavailable" means the API couldn't be reached to find out, which is not the same as signed out. */
export type SessionStatus = "loading" | "signedOut" | "signedIn" | "unavailable";

export interface Session {
  status: SessionStatus;
  /** Who is signed in, and their care home. Null unless signed in. */
  me: Me | null;
  /** Signs in and loads who that is. Gives the problem if either fails, or null. */
  signIn: (userName: string, password: string) => Promise<ApiProblem | null>;
  signOut: () => Promise<void>;
  /** After "unavailable", tries again to find out whether anyone is signed in. */
  retry: () => void;
}

export const meQueryKey = ["me"] as const;

export const isAdmin = (me: Me) => me.role.toLowerCase() === "admin";

function meQuery(client: ApiClient, session: SessionStore) {
  return queryOptions({
    queryKey: meQueryKey,
    queryFn: async () => {
      const { data, response } = await client.GET("/api/me");
      if (data !== undefined) return data;
      // The client has already renewed the session once for this; the API still refuses it.
      if (response.status === 401) session.setAccessToken(null);
      throw new Error(`Loading who is signed in failed with status ${response.status}`);
    },
    // It changes rarely, and the page that changes the home refreshes it.
    staleTime: 5 * 60_000,
    // "Try again" retries. Retrying by itself would only keep the person waiting longer.
    retry: false,
  });
}

type Start = "renewing" | "done" | "failed";

const SessionContext = createContext<Session | null>(null);

/** Finds out on mount whether anyone is signed in, and keeps track of who. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { client, session, baseUrl, lock } = useApi();
  const queryClient = useQueryClient();
  const subscribe = useCallback((onChange: () => void) => session.subscribe(onChange), [session]);
  const token = useSyncExternalStore(subscribe, () => session.getAccessToken());

  // A reload loses the access token, which lives only in memory, so the app starts by swapping
  // the refresh cookie for a new one. Mounting twice shares the one renewal.
  const [start, setStart] = useState<Start>("renewing");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    renewSession(session, baseUrl, lock).then(
      () => {
        if (current) setStart("done");
      },
      // An outage, or too many requests: the session may still be good, so don't sign out.
      () => {
        if (current) setStart("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [session, baseUrl, lock, attempt]);

  // Whenever the session ends (signed out, timed out, or ended by the API), forget everything
  // fetched under it: office computers are shared.
  useEffect(
    () =>
      session.subscribe(() => {
        if (session.getAccessToken() === null) queryClient.clear();
      }),
    [session, queryClient],
  );

  const me = useQuery({ ...meQuery(client, session), enabled: start === "done" && token !== null });

  let status: SessionStatus;
  if (start === "renewing") status = "loading";
  else if (start === "failed") status = "unavailable";
  else if (token === null) status = "signedOut";
  else if (me.data !== undefined) status = "signedIn";
  else if (me.isError && !me.isFetching) status = "unavailable";
  else status = "loading";

  const signIn = useCallback(
    async (userName: string, password: string): Promise<ApiProblem | null> => {
      try {
        const login = await client.POST("/api/auth/login", { body: { userName, password } });
        if (login.data === undefined) return toProblem(login.response.status, login.error);
        const { accessToken } = login.data;

        // Who it is comes before the token is stored, so the app goes straight from signed out
        // to signed in and the sign-in page stays on screen until then.
        const who = await client.GET("/api/me", { headers: { Authorization: `Bearer ${accessToken}` } });
        if (who.data === undefined) return toProblem(who.response.status, who.error);
        queryClient.setQueryData(meQueryKey, who.data);
        session.setAccessToken(accessToken);
        return null;
      } catch {
        // The request never got an answer.
        return toProblem(0, null);
      }
    },
    [client, session, queryClient],
  );

  const signOut = useCallback(async () => {
    const loggingOut = client.POST("/api/auth/logout");
    // This tab is signed out now, whatever the API says or however long it takes to say it.
    session.setAccessToken(null);
    try {
      await loggingOut;
    } catch {
      // The API couldn't be reached. The refresh cookie it would have revoked still expires.
    }
  }, [client, session]);

  const retry = useCallback(() => {
    if (start === "failed") {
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
