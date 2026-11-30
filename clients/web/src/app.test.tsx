import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { components } from "@vcare/api";
import { http, HttpResponse } from "msw";
import { StrictMode } from "react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { app, renderApp, signInAs } from "./test/render";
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

let refreshCalls: number;
let logoutCalls: number;
// The session's requests to the API, in the order they were made.
let requests: string[];

function refreshAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/auth/refresh", () => {
      refreshCalls++;
      requests.push("refresh");
      return answer();
    }),
  );
}

function logoutAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/auth/logout", () => {
      logoutCalls++;
      requests.push("logout");
      return answer();
    }),
  );
}

const loggedOut = () => new HttpResponse(null, { status: 204 });
const noAnswer = () => HttpResponse.error();
const neverAnswers = () => new Promise<never>(() => undefined);

const refreshGives = () => refreshAnswers(() => HttpResponse.json({ accessToken: "t", refreshToken: null }));
const refreshRefused = () =>
  refreshAnswers(() => HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }));
const outage = () => new HttpResponse(null, { status: 503 });

// Answers /api/me for the token the refresh gave, and refuses any other.
function meIs(me: Me) {
  server.use(
    http.get("*/api/me", ({ request }) =>
      request.headers.get("authorization") === "Bearer t"
        ? HttpResponse.json(me)
        : HttpResponse.json({ status: 401, code: "Auth.InvalidToken" }, { status: 401 }),
    ),
  );
}

const signInHeading = () => screen.findByRole("heading", { name: "Sign in to VCare" });
const idleWarning = "You'll be signed out in 1 minute";
const signOutOwed = "vcare.signOutOwed";

async function signOutFromMenu() {
  await userEvent.click(await screen.findByRole("button", { name: /Ada/ }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
}

/**
 * Stands in for the timers behind `AbortSignal.timeout`, so a test needn't wait for them. Gives
 * how long each request was given, and `expire`, which runs every timer out now.
 */
function fakeTimeouts() {
  const timers: AbortController[] = [];
  const given: number[] = [];
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const timer = new AbortController();
    timers.push(timer);
    given.push(ms);
    return timer.signal;
  });
  onTestFinished(() => timeout.mockRestore());
  const expire = () => {
    for (const timer of timers) timer.abort(new DOMException("Took too long.", "TimeoutError"));
  };
  return { given, expire };
}

// Moves the fake clock on, running the timers that fall due, as React expects of a test.
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  refreshCalls = 0;
  logoutCalls = 0;
  requests = [];
  refreshGives();
  meIs(ada);
  logoutAnswers(loggedOut);
});

it("sends a signed-out visitor to sign in", async () => {
  refreshRefused();
  renderApp("/");
  expect(await signInHeading()).toBeVisible();
});

it("remembers where a signed-out visitor was going", async () => {
  refreshRefused();
  const { router } = renderApp("/settings");
  await signInHeading();
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(router.state.location.search).toEqual({ redirect: "/settings" });
});

it("keeps a signed-in admin signed in across a reload, with the home's clock", async () => {
  vi.setSystemTime(new Date("2026-07-01T09:42:10Z")); // the device is on Auckland time
  renderApp("/");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(screen.getByText("10:42")).toBeVisible();
  expect(screen.getByText("UK time")).toBeVisible();
});

it("moves the home's clock on every 15 seconds", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-07-01T09:42:50Z"));
  renderApp("/");
  await screen.findByText("Rosewood House");
  expect(screen.getByText("10:42")).toBeVisible();
  await wait(15_000);
  expect(screen.getByText("10:43")).toBeVisible();
});

it("calls refresh once on load, never in a loop", async () => {
  refreshRefused();
  renderApp("/");
  await signInHeading();
  expect(refreshCalls).toBe(1);
});

it("calls refresh once even when React mounts the app twice", async () => {
  render(<StrictMode>{app("/")}</StrictMode>);
  await screen.findByText("Rosewood House");
  expect(refreshCalls).toBe(1);
});

it("sends the person to sign in when the API won't take even a renewed token", async () => {
  refreshAnswers(() => HttpResponse.json({ accessToken: "not-accepted", refreshToken: null }));
  renderApp("/");
  expect(await signInHeading()).toBeVisible();
  expect(refreshCalls).toBe(2); // on load, then once more for the 401, and no more
});

it("sends a carer to the carer app", async () => {
  meIs({ ...ada, role: "Carer" });
  renderApp("/");
  expect(await screen.findByText(/Use the carer app on your phone or tablet/)).toBeVisible();
});

it("lets an admin in whatever the case of their role", async () => {
  meIs({ ...ada, role: "ADMIN" });
  renderApp("/");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
});

it("sends an admin who opens the carer app page to the office app", async () => {
  renderApp("/carer-app");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
});

it("lets a carer sign out from the carer app page", async () => {
  meIs({ ...ada, role: "Carer" });
  renderApp("/");
  await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
  expect(await signInHeading()).toBeVisible();
  expect(logoutCalls).toBe(1);
});

it("sends a signed-in admin from sign-in to the home page", async () => {
  const { router } = renderApp("/sign-in");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(router.state.location.pathname).toBe("/");
});

it("warns about a clock still on UTC", async () => {
  meIs({ ...ada, careHome: { ...ada.careHome, timeZoneId: "UTC" } });
  renderApp("/");
  expect(await screen.findByRole("link", { name: /Set it to your local time zone/ })).toHaveAttribute(
    "href",
    "/settings",
  );
});

it("shows no UTC warning for a home on its local time", async () => {
  renderApp("/");
  await screen.findByText("Rosewood House");
  expect(screen.queryByText(/Your home's clock is set to UTC/)).not.toBeInTheDocument();
});

it("warns at 29 idle minutes and signs out at 30", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderApp("/");
  await screen.findByText("Rosewood House");
  await wait(29 * 60_000);
  expect(screen.getByText(idleWarning)).toBeVisible();
  await wait(60_000);
  expect(logoutCalls).toBe(1);
  expect(await signInHeading()).toBeVisible();
});

it("signs a carer out of the carer app page after 30 idle minutes too", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  meIs({ ...ada, role: "Carer" });
  renderApp("/");
  await screen.findByText(/Use the carer app on your phone or tablet/);
  await wait(29 * 60_000);
  expect(screen.getByText(idleWarning)).toBeVisible();
  await wait(60_000);
  expect(await signInHeading()).toBeVisible();
  expect(logoutCalls).toBe(1);
});

it("keeps the person signed in when they choose to stay", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderApp("/");
  await screen.findByText("Rosewood House");
  await wait(29 * 60_000);
  // A click alone, as a screen reader gives: no pointer or key press comes before it.
  fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
  expect(screen.queryByText(idleWarning)).not.toBeInTheDocument();
  await wait(2 * 60_000);
  expect(logoutCalls).toBe(0);
  expect(screen.getByText("Rosewood House")).toBeVisible();
});

it("puts focus back where it was when the person chooses to stay", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderApp("/");
  const userMenu = await screen.findByRole("button", { name: /Ada/ });
  act(() => userMenu.focus());
  await wait(29 * 60_000);
  const stay = screen.getByRole("button", { name: "Stay signed in" });
  expect(stay).toHaveFocus();

  fireEvent.click(stay);
  await wait(0);
  expect(screen.queryByText(idleWarning)).not.toBeInTheDocument();
  expect(userMenu).toHaveFocus();
});

it("counts a click or a key press as activity", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderApp("/");
  await screen.findByText("Rosewood House");
  await wait(20 * 60_000);
  await user.click(document.body);
  await wait(20 * 60_000);
  await user.keyboard("{Shift}");
  await wait(20 * 60_000);
  expect(screen.queryByText(idleWarning)).not.toBeInTheDocument();
  await wait(9 * 60_000);
  expect(screen.getByText(idleWarning)).toBeVisible();
  expect(logoutCalls).toBe(0);
});

it("signs out at once when the tab comes back after the computer slept past 30 minutes", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderApp("/");
  await screen.findByText("Rosewood House");
  vi.setSystemTime(Date.now() + 31 * 60_000); // asleep: the clock moved on, but no timer ran
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await signInHeading()).toBeVisible();
  await vi.waitFor(() => expect(logoutCalls).toBe(1)); // the tab signs out first, then tells the API
});

it("signs out from the user menu", async () => {
  const { queryClient } = renderApp("/");
  await userEvent.click(await screen.findByRole("button", { name: /Ada/ }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(logoutCalls).toBe(1);
  expect(await signInHeading()).toBeVisible();
  expect(queryClient.getQueryData(["me"])).toBeUndefined(); // nothing of the last person's is kept
});

it("sends the person to sign in when /api/me refuses them, rather than saying VCare can't be reached", async () => {
  server.use(
    http.get("*/api/me", () => HttpResponse.json({ status: 403, code: "Auth.Forbidden" }, { status: 403 })),
  );
  renderApp("/");
  expect(await signInHeading()).toBeVisible();
  expect(screen.queryByText("We can't reach VCare right now.")).not.toBeInTheDocument();
  // Only the API can clear the refresh cookie, so it's told, as for any other sign-out.
  await vi.waitFor(() => expect(logoutCalls).toBe(1));
});

it("says VCare can't be reached when /api/me gets no answer at all", async () => {
  server.use(http.get("*/api/me", () => HttpResponse.error()));
  renderApp("/");
  expect(await screen.findByRole("heading", { name: "We can't reach VCare right now." })).toBeVisible();
});

it("says so when it can't reach VCare, and tries again when asked", async () => {
  refreshAnswers(outage);
  renderApp("/");
  expect(await screen.findByRole("heading", { name: "We can't reach VCare right now." })).toBeVisible();

  refreshGives();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(refreshCalls).toBe(2);
});

it("says so when it can't load who is signed in, and tries again when asked", async () => {
  server.use(http.get("*/api/me", outage));
  renderApp("/");
  expect(await screen.findByRole("heading", { name: "We can't reach VCare right now." })).toBeVisible();

  meIs(ada);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(refreshCalls).toBe(1);
});

it.each([
  ["gets no answer", noAnswer],
  ["is turned away as too many requests", () => new HttpResponse(null, { status: 429 })],
  ["fails", outage],
])("remembers that a sign-out is owed when logout %s", async (_, answer) => {
  logoutAnswers(answer);
  renderApp("/");
  await signOutFromMenu();
  expect(await signInHeading()).toBeVisible();
  await vi.waitFor(() => expect(localStorage.getItem(signOutOwed)).toBe("1"));
});

it("remembers that a sign-out is owed when /api/me refuses the person and logout gets no answer", async () => {
  server.use(
    http.get("*/api/me", () => HttpResponse.json({ status: 403, code: "Auth.Forbidden" }, { status: 403 })),
  );
  logoutAnswers(noAnswer);
  renderApp("/");
  expect(await signInHeading()).toBeVisible();
  await vi.waitFor(() => expect(localStorage.getItem(signOutOwed)).toBe("1"));
});

it("signs out first on the next start when the last sign-out didn't reach VCare", async () => {
  logoutAnswers(noAnswer);
  const lastPerson = renderApp("/");
  await signOutFromMenu();
  await signInHeading();
  await vi.waitFor(() => expect(localStorage.getItem(signOutOwed)).toBe("1"));
  lastPerson.unmount();

  // The next person opens VCare. This time the logout gets through and clears the cookie.
  requests = [];
  logoutAnswers(loggedOut);
  refreshRefused();
  renderApp("/");
  expect(await signInHeading()).toBeVisible();
  expect(requests).toEqual(["logout", "refresh"]);
  expect(localStorage.getItem(signOutOwed)).toBeNull();
});

it("won't refresh while a sign-out is owed and can't be made, and tries again when asked", async () => {
  localStorage.setItem(signOutOwed, "1");
  logoutAnswers(noAnswer);
  renderApp("/");
  expect(await screen.findByRole("heading", { name: "We couldn't finish signing you out." })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("Check your connection, then try again.");
  expect(requests).toEqual(["logout"]);
  expect(localStorage.getItem(signOutOwed)).toBe("1");

  logoutAnswers(loggedOut);
  refreshRefused();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await signInHeading()).toBeVisible();
  expect(requests).toEqual(["logout", "logout", "refresh"]);
  expect(localStorage.getItem(signOutOwed)).toBeNull();
});

it("forgets an owed sign-out once someone signs in, as signing in replaces the cookie", async () => {
  logoutAnswers(noAnswer);
  server.use(
    http.post("*/api/auth/login", () => HttpResponse.json({ accessToken: "t", refreshToken: null })),
  );
  renderApp("/");
  await signOutFromMenu();
  await signInHeading();
  await vi.waitFor(() => expect(localStorage.getItem(signOutOwed)).toBe("1"));

  await signInAs("ada", "Passw0rd!");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(localStorage.getItem(signOutOwed)).toBeNull();
});

it("counts a refresh with no answer in 10 seconds as VCare being unreachable", async () => {
  const timeouts = fakeTimeouts();
  refreshAnswers(neverAnswers);
  renderApp("/");
  await vi.waitFor(() => expect(timeouts.given).toEqual([10_000]));
  timeouts.expire();
  expect(await screen.findByRole("heading", { name: "We can't reach VCare right now." })).toBeVisible();
});

it("remembers that a sign-out is owed when logout has no answer in 10 seconds", async () => {
  renderApp("/");
  await screen.findByText("Rosewood House");
  const timeouts = fakeTimeouts();
  logoutAnswers(neverAnswers);
  await signOutFromMenu();
  expect(await signInHeading()).toBeVisible();
  await vi.waitFor(() => expect(timeouts.given).toEqual([10_000]));
  expect(localStorage.getItem(signOutOwed)).toBeNull();
  timeouts.expire();
  await vi.waitFor(() => expect(localStorage.getItem(signOutOwed)).toBe("1"));
});
