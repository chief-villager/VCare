import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { components } from "@vcare/api";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import type { TabMessage } from "./lib/tabs";
import { hearTabs, newChannel, renderApp, renderSession, talkingTab } from "./test/render";
import { server } from "./test/setup";

type Me = components["schemas"]["MeResponse"];

const ada: Me = {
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
const bob: Me = { ...ada, staffId: "7d1e5c3a-0b2f-4e9d-8c7b-6a5f4e3d2c1b", firstName: "Bob", role: "Carer" };
const people: Record<string, Me> = { ada, bob };

// One browser: its refresh cookie, which every tab shares, says who is signed in.
let cookie: "ada" | "bob" | null;
let issued: number;
let logoutCalls: number;

const ownerOf = (request: Request) =>
  request.headers.get("authorization")?.replace("Bearer ", "").split("-")[0] ?? "";
const refused = () => HttpResponse.json({ status: 401, code: "Auth.InvalidToken" }, { status: 401 });

beforeEach(() => {
  cookie = "ada";
  issued = 0;
  logoutCalls = 0;
  server.use(
    http.post("*/api/auth/refresh", () =>
      cookie === null
        ? refused()
        : HttpResponse.json({ accessToken: `${cookie}-${++issued}`, refreshToken: null }),
    ),
    http.post("*/api/auth/login", async ({ request }) => {
      const { userName } = (await request.json()) as { userName: "ada" | "bob" };
      cookie = userName;
      return HttpResponse.json({ accessToken: `${userName}-${++issued}`, refreshToken: null });
    }),
    http.post("*/api/auth/logout", () => {
      logoutCalls++;
      cookie = null;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/me", ({ request }) => {
      const me = people[ownerOf(request)];
      return me === undefined ? refused() : HttpResponse.json(me);
    }),
  );
});

// Timers are faked in some tests, but messages between tabs travel on the real event loop.
const realSetTimeout = globalThis.setTimeout;
const pause = (ms: number) => act(() => new Promise<void>((resolve) => realSetTimeout(resolve, ms)));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const idleWarning = "You'll be signed out in 1 minute";
const signInHeading = { name: "Sign in to VCare" };

it("keeps a tab signed in at 30 minutes while another tab is in use", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const channel = newChannel();
  renderApp("/", { channel });
  await screen.findByText("Rosewood House");
  const other = talkingTab(channel);
  const heard = hearTabs(channel);

  await wait(20 * 60_000);
  other.post({ type: "active" });
  await vi.waitFor(() => expect(heard).toEqual([{ type: "active" }])); // it has reached every tab
  await wait(20 * 60_000);
  expect(screen.queryByText(idleWarning)).not.toBeInTheDocument();
  expect(logoutCalls).toBe(0);

  await wait(9 * 60_000); // 29 minutes after the other tab was last used
  expect(screen.getByText(idleWarning)).toBeVisible();
});

it("tells the other tabs when it's in use, at most once every 30 seconds", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const channel = newChannel();
  renderApp("/", { channel });
  await screen.findByText("Rosewood House");
  const heard = hearTabs(channel);

  await user.keyboard("{Shift}");
  await vi.waitFor(() => expect(heard).toEqual<TabMessage[]>([{ type: "active" }]));
  await wait(10_000);
  await user.click(document.body);
  await wait(19_000);
  await user.keyboard("{Shift}");
  await pause(50);
  expect(heard).toHaveLength(1); // 29 seconds on: too soon to say so again

  await wait(2_000);
  await user.keyboard("{Shift}");
  await vi.waitFor(() => expect(heard).toHaveLength(2));
  await pause(50);
  expect(heard).toEqual<TabMessage[]>([{ type: "active" }, { type: "active" }]);
});

it("signs every tab out when one signs out, with one logout call in all", async () => {
  const channel = newChannel();
  const first = renderApp("/", { channel });
  const second = renderApp("/", { channel });
  await within(first.container).findByText("Rosewood House");
  await within(second.container).findByText("Rosewood House");
  second.queryClient.setQueryData(["residents"], ["Audrey Smith"]); // something the second tab had loaded

  await userEvent.click(within(first.container).getByRole("button", { name: /Ada/ }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

  expect(await within(second.container).findByRole("heading", signInHeading)).toBeVisible();
  expect(second.queryClient.getQueryData(["residents"])).toBeUndefined();
  expect(second.queryClient.getQueryData(["me"])).toBeUndefined();
  await vi.waitFor(() => expect(logoutCalls).toBe(1));
  await pause(50);
  expect(logoutCalls).toBe(1); // the other tab didn't log out again
});

it("moves a tab to the carer app when, after a sign-out, a carer signs in in another tab", async () => {
  const channel = newChannel();
  const first = renderApp("/", { channel });
  await within(first.container).findByText("Rosewood House");
  const other = await renderSession({ channel });

  await other.signOut();
  expect(await within(first.container).findByRole("heading", signInHeading)).toBeVisible();
  await other.signIn("bob", "Passw0rd!");

  expect(await within(first.container).findByText(/Use the carer app on your phone or tablet/)).toBeVisible();
  expect(first.router.state.location.pathname).toBe("/carer-app");
});

it("forgets the last person's screen when a renewal brings back someone else's token", async () => {
  const first = renderApp("/"); // on a channel of its own, so it hears nothing from other tabs
  await screen.findByText("Rosewood House");
  first.queryClient.setQueryData(["residents"], ["Audrey Smith"]);
  server.use(
    // Ada's access token has expired.
    http.get("*/api/staff", ({ request }) =>
      ownerOf(request) === cookie ? HttpResponse.json([]) : refused(),
    ),
  );

  cookie = "bob"; // a carer signed in elsewhere in this browser
  await act(() => first.api.client.GET("/api/staff")); // refused, renewed with Bob's token, and sent again

  expect(await screen.findByText(/Use the carer app on your phone or tablet/)).toBeVisible();
  expect(first.queryClient.getQueryData(["residents"])).toBeUndefined();
  expect(first.queryClient.getQueryData<Me>(["me"])?.staffId).toBe(bob.staffId);
});
