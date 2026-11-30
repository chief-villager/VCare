import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ApiProblem } from "@vcare/api";
import { http, HttpResponse } from "msw";
import { useEffect } from "react";
import { afterEach, expect } from "vitest";
import { App } from "../App";
import { ApiProvider, createApi } from "../lib/api";
import { SessionProvider, useSession, type Me, type Session, type SessionStatus } from "../lib/session";
import { createTabs, type TabMessage, type Tabs } from "../lib/tabs";
import { createAppRouter } from "../router";
import { server } from "./setup";

// jsdom's fetch can't take a relative URL, so tests name the origin the handlers answer for.
const baseUrl = "http://localhost";

interface TabOptions {
  /** The channel the tabs share. Each render gets one of its own unless two are to hear each other. */
  channel?: string;
}

const openTabs: Tabs[] = [];
afterEach(() => {
  for (const tabs of openTabs.splice(0)) tabs.close();
});

/** An admin of Rosewood House. */
export const ada: Me = {
  staffId: "0b9c7a52-1f3e-4d8a-9c61-2a4b6d8e0f13",
  firstName: "Ada",
  lastName: "Lovelace",
  role: "Admin",
  careHome: {
    id: "5e2d1c0b-7a69-4f58-8e47-3d2c1b0a9f8e",
    name: "Rosewood House",
    address: "1 High Street, Bath",
    email: "office@rosewood.test",
    timeZoneId: "Europe/London",
  },
};

/**
 * Answers as the API does while `me` is signed in in this browser: the refresh cookie gives a
 * token, `/api/me` is them, and logout ends the session. Counts the logouts.
 */
export function signedIn(me: Me = ada) {
  const seen = { logouts: 0 };
  server.use(
    http.post("*/api/auth/refresh", () => HttpResponse.json({ accessToken: "t", refreshToken: null })),
    http.get("*/api/me", () => HttpResponse.json(me)),
    http.post("*/api/auth/logout", () => {
      seen.logouts++;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return seen;
}

/** A name for a channel no other test uses. */
export const newChannel = () => `vcare-session-test-${crypto.randomUUID()}`;

/** A tab that only talks: it posts and hears messages on `channel`, with no session or pages. */
export function talkingTab(channel: string) {
  const tabs = createTabs(channel);
  openTabs.push(tabs);
  return tabs;
}

/** Every message on `channel` from here on, as another tab would hear them. */
export function hearTabs(channel: string) {
  const heard: TabMessage[] = [];
  talkingTab(channel).listen((message) => heard.push(message));
  return heard;
}

function newApi({ channel = newChannel() }: TabOptions) {
  return createApi({ baseUrl, tabs: talkingTab(channel) });
}

function build(path: string, options: TabOptions) {
  const api = newApi(options);
  const queryClient = new QueryClient();
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  return { api, queryClient, router, ui: <App api={api} queryClient={queryClient} router={router} /> };
}

/** The whole app at `path`, with a fresh router, query client and session, to render as you like. */
export function app(path: string, options: TabOptions = {}) {
  return build(path, options).ui;
}

/** Renders the whole app at `path`, with a fresh router, query client and session. */
export function renderApp(path: string, options: TabOptions = {}) {
  const { api, queryClient, router, ui } = build(path, options);
  return { ...render(ui), router, queryClient, api, session: api.session };
}

/**
 * Renders a session with no pages, as another tab, and waits until it knows whether anyone is
 * signed in. It keeps every status the session passes through.
 */
export async function renderSession(options: TabOptions = {}) {
  const api = newApi(options);
  const queryClient = new QueryClient();
  const seen: { statuses: SessionStatus[]; session: Session | null } = { statuses: [], session: null };
  function Probe() {
    const session = useSession();
    useEffect(() => {
      seen.statuses.push(session.status);
      seen.session = session;
    });
    return <p>{session.me === null ? session.status : `${session.status} as ${session.me.firstName}`}</p>;
  }
  const rendered = render(
    <ApiProvider api={api}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </QueryClientProvider>
    </ApiProvider>,
  );
  await waitFor(() => expect(seen.session?.status ?? "loading").not.toBe("loading"));
  const session = () => seen.session!;

  const signIn = async (userName: string, password: string) => {
    let problem: ApiProblem | null = null;
    await act(async () => {
      problem = await session().signIn(userName, password);
    });
    return problem;
  };
  const signOut = () => act(() => session().signOut());
  return { ...rendered, api, queryClient, seen, session, signIn, signOut };
}

/**
 * Signs in on the sign-in page, and waits until the page has moved on or has said why it can't.
 */
export async function signInAs(userName: string, password: string) {
  await userEvent.type(await screen.findByLabelText("Username"), userName);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => {
    const onSignIn = screen.queryByRole("heading", { name: "Sign in to VCare" }) !== null;
    if (onSignIn && screen.queryAllByRole("alert").length === 0) throw new Error("Still signing in");
  });
}

/**
 * While a form is saving, presses its button again and presses Enter in one of its fields, which
 * presses the button too. Neither may send the form a second time.
 */
export async function sendAgain(button: HTMLElement, field: HTMLElement) {
  await userEvent.click(button);
  await userEvent.type(field, "{Enter}");
}

/** Types `password` as the new password and again as its confirmation. */
export async function fillPasswords(password: string) {
  await userEvent.type(await screen.findByLabelText("New password"), password);
  await userEvent.type(screen.getByLabelText("Confirm new password"), password);
}
