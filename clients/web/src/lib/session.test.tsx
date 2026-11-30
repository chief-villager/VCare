import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { renderSession } from "../test/render";
import { server } from "../test/setup";
import type { Me } from "./session";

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

let loginBodies: unknown[];

beforeEach(() => {
  loginBodies = [];
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
    http.post("*/api/auth/login", async ({ request }) => {
      loginBodies.push(await request.json());
      return HttpResponse.json({ accessToken: "t2", refreshToken: null });
    }),
    http.get("*/api/me", ({ request }) =>
      request.headers.get("authorization") === "Bearer t2"
        ? HttpResponse.json(ada)
        : HttpResponse.json({ status: 401, code: "Auth.InvalidToken" }, { status: 401 }),
    ),
  );
});

async function signedOutSession() {
  const tab = await renderSession();
  expect(screen.getByText("signedOut")).toBeVisible();
  return tab;
}

it("signs in, and knows who it is before it says so", async () => {
  const { api, seen, signIn } = await signedOutSession();
  await expect(signIn("ada", "Passw0rd!")).resolves.toBeNull();
  expect(loginBodies).toEqual([{ userName: "ada", password: "Passw0rd!" }]);
  expect(screen.getByText("signedIn as Ada")).toBeVisible();
  expect(api.session.getAccessToken()).toBe("t2");
  // Straight from signed out to signed in, so the sign-in page stays until it can move on.
  expect(seen.statuses.slice(seen.statuses.indexOf("signedOut"))).not.toContain("loading");
});

it("gives the API's problem when sign-in is refused, and stays signed out", async () => {
  server.use(
    http.post("*/api/auth/login", () =>
      HttpResponse.json(
        { title: "Unauthorized", status: 401, code: "Auth.InvalidCredentials" },
        { status: 401 },
      ),
    ),
  );
  const { api, signIn } = await signedOutSession();
  await expect(signIn("ada", "wrong")).resolves.toMatchObject({
    status: 401,
    code: "Auth.InvalidCredentials",
  });
  expect(screen.getByText("signedOut")).toBeVisible();
  expect(api.session.getAccessToken()).toBeNull();
});

it("gives a problem, rather than throwing, when VCare can't be reached", async () => {
  server.use(http.post("*/api/auth/login", () => HttpResponse.error()));
  const { signIn } = await signedOutSession();
  await expect(signIn("ada", "Passw0rd!")).resolves.toMatchObject({ status: 0, code: null });
  expect(screen.getByText("signedOut")).toBeVisible();
});

it("waits for a sign-out still on its way before it signs in, so the old logout can't end the new session", async () => {
  const events: string[] = [];
  let answerLogout!: () => void;
  const logoutAnswered = new Promise<void>((resolve) => (answerLogout = resolve));
  server.use(
    http.post("*/api/auth/logout", async () => {
      events.push("logout received");
      await logoutAnswered;
      events.push("logout answered");
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/auth/login", () => {
      events.push("login received");
      return HttpResponse.json({ accessToken: "t2", refreshToken: null });
    }),
  );
  const { session, signOut, signIn } = await signedOutSession();

  const signingOut = signOut();
  const signingIn = signIn("ada", "Passw0rd!");
  await vi.waitFor(() => expect(events).toContain("logout received"));
  await new Promise((resolve) => setTimeout(resolve, 50)); // time enough to post the login, if it didn't wait
  expect(events).toEqual(["logout received"]);

  answerLogout();
  await Promise.all([signingOut, signingIn]);
  expect(events).toEqual(["logout received", "logout answered", "login received"]);
  expect(session().status).toBe("signedIn");
});
