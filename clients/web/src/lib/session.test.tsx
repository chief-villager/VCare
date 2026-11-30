import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import type { ApiProblem } from "@vcare/api";
import { http, HttpResponse } from "msw";
import { useEffect } from "react";
import { beforeEach, expect, it } from "vitest";
import { server } from "../test/setup";
import { ApiProvider, createApi } from "./api";
import { SessionProvider, useSession, type Me, type Session, type SessionStatus } from "./session";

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

// Renders the session alone, and keeps every status it passes through.
async function signedOutSession() {
  const api = createApi({ baseUrl: "http://localhost" });
  const seen: { statuses: SessionStatus[]; session: Session | null } = { statuses: [], session: null };
  function Probe() {
    const session = useSession();
    useEffect(() => {
      seen.statuses.push(session.status);
      seen.session = session;
    });
    return <p>{session.me === null ? session.status : `${session.status} as ${session.me.firstName}`}</p>;
  }
  render(
    <ApiProvider api={api}>
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </QueryClientProvider>
    </ApiProvider>,
  );
  await screen.findByText("signedOut");
  const signIn = async (userName: string, password: string) => {
    let problem: ApiProblem | null = null;
    await act(async () => {
      problem = await seen.session!.signIn(userName, password);
    });
    return problem;
  };
  return { api, seen, signIn };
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
