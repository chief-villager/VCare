import { browserLock, createApiClient, createSessionStore, type LockFn, type SessionStore } from "@vcare/api";
import { createContext, createElement, useContext, type ReactNode } from "react";
import { createTabs, type Tabs } from "./tabs";

export type ApiClient = ReturnType<typeof createApiClient>;

/** The typed client, and the session it signs requests with. */
export interface Api {
  client: ApiClient;
  session: SessionStore;
  /** Where the API is: empty for the page's own origin, as when the API serves the app. */
  baseUrl: string;
  /** Keeps tabs from refreshing the session at the same moment. */
  lock: LockFn;
  /** The other tabs of the app in this browser, which share the session. */
  tabs: Tabs;
}

export function createApi({
  baseUrl = "",
  lock = browserLock,
  tabs = createTabs(),
}: { baseUrl?: string; lock?: LockFn; tabs?: Tabs } = {}): Api {
  const session = createSessionStore();
  return { client: createApiClient({ baseUrl, session, lock }), session, baseUrl, lock, tabs };
}

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ api, children }: { api: Api; children: ReactNode }) {
  return createElement(ApiContext, { value: api }, children);
}

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (api === null) throw new Error("useApi needs an ApiProvider above it");
  return api;
}
