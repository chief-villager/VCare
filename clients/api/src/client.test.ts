import { http, HttpResponse, type JsonBodyType } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi, type Mock } from "vitest";
import { createApiClient } from "./client";
import type { LockFn } from "./lock";
import { toProblem } from "./problem";
import type { components } from "./schema";
import { createSessionStore, renewSession, type SessionStore } from "./session";

const baseUrl = "http://localhost";

const me: components["schemas"]["MeResponse"] = {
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

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

let lockNames: string[];
let refreshCalls: number;
let session: SessionStore;
let onSignedOut: Mock<() => void>;

// Records the lock names asked for, and runs each holder after the one before it.
let lockQueue: Promise<unknown>;
const lock: LockFn = (name, fn) => {
  lockNames.push(name);
  const run = lockQueue.then(fn);
  lockQueue = run.catch(() => undefined);
  return run;
};

beforeEach(() => {
  lockNames = [];
  refreshCalls = 0;
  lockQueue = Promise.resolve();
  session = createSessionStore();
  onSignedOut = vi.fn<() => void>();
});

function client() {
  return createApiClient({ baseUrl, session, lock, onSignedOut });
}

function problem(status: number, code: string) {
  return HttpResponse.json({ title: "Unauthorized", status, code }, { status });
}

// The API's answer to a token it no longer accepts.
const expired = () => problem(401, "Auth.InvalidToken");

function refreshGives(accessToken: string) {
  server.use(
    http.post("*/api/auth/refresh", () => {
      refreshCalls++;
      return HttpResponse.json({ accessToken, refreshToken: null });
    }),
  );
}

function refreshRefused() {
  server.use(
    http.post("*/api/auth/refresh", () => {
      refreshCalls++;
      return problem(401, "Auth.NoRefreshToken");
    }),
  );
}

// Answers 401 to any token but the one given.
function acceptsOnly(token: string, path: string, body: JsonBodyType) {
  server.use(
    http.get(`*${path}`, ({ request }) =>
      request.headers.get("authorization") === `Bearer ${token}` ? HttpResponse.json(body) : expired(),
    ),
  );
}

it("sends the web header and the access token on every request", async () => {
  const seen: Headers[] = [];
  server.use(
    http.get("*/api/me", ({ request }) => {
      seen.push(request.headers);
      return HttpResponse.json(me);
    }),
  );
  session.setAccessToken("t1");
  await createApiClient({ baseUrl, session, lock }).GET("/api/me");
  expect(seen[0]!.get("x-vcare-client")).toBe("web");
  expect(seen[0]!.get("authorization")).toBe("Bearer t1");
});

it("sends no Authorization header when there's no token", async () => {
  const seen: Headers[] = [];
  server.use(
    http.post("*/api/auth/login", ({ request }) => {
      seen.push(request.headers);
      return HttpResponse.json({ accessToken: "t1", refreshToken: null });
    }),
  );
  await client().POST("/api/auth/login", { body: { userName: "ada", password: "pw" } });
  expect(seen[0]!.get("x-vcare-client")).toBe("web");
  expect(seen[0]!.has("authorization")).toBe(false);
});

it("refreshes once on a 401, retries with the new token, and returns the retried response", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  refreshGives("t2");
  const { data } = await client().GET("/api/me");
  expect(data?.firstName).toBe("Ada");
  expect(refreshCalls).toBe(1);
  expect(session.getAccessToken()).toBe("t2");
});

it("calls fetch the way a browser allows: never as a method of another object", async () => {
  // A browser's fetch throws when its receiver isn't the window; Node's and MSW's don't check.
  // Stubbed before the client exists, because openapi-fetch keeps the fetch it finds then.
  const mocked = globalThis.fetch;
  const calls: string[] = [];
  vi.stubGlobal("fetch", function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    if (this !== undefined && this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    }
    const request = new Request(input, init);
    calls.push(`${request.method} ${new URL(request.url).pathname}`);
    return mocked(request);
  });
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  refreshGives("t2");

  const { data } = await client().GET("/api/me");
  expect(data?.firstName).toBe("Ada");
  expect(calls).toEqual(["GET /api/me", "POST /api/auth/refresh", "GET /api/me"]);
});

it("sends the original body again when it retries", async () => {
  session.setAccessToken("t1");
  const bodies: unknown[] = [];
  server.use(
    http.put("*/api/carehome/me", async ({ request }) => {
      if (request.headers.get("authorization") !== "Bearer t2") return expired();
      bodies.push(await request.json());
      return new HttpResponse(null, { status: 200 });
    }),
  );
  refreshGives("t2");
  const update = { name: "Rosewood Lodge", address: null, email: null };
  const { response } = await client().PUT("/api/carehome/me", { body: update });
  expect(response.status).toBe(200);
  expect(bodies).toEqual([update]);
});

it("shares one refresh between requests that fail at the same moment", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  acceptsOnly("t2", "/api/staff", []);
  acceptsOnly("t2", "/api/carehome/me", me.careHome);
  refreshGives("t2");
  const c = client();
  const results = await Promise.all([c.GET("/api/me"), c.GET("/api/staff"), c.GET("/api/carehome/me")]);
  expect(results.map((r) => r.response.status)).toEqual([200, 200, 200]);
  expect(refreshCalls).toBe(1);
});

it("doesn't refresh again for a 401 that comes back after another request's refresh", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  let refreshed!: () => void;
  const afterRefresh = new Promise<void>((resolve) => (refreshed = resolve));
  session.subscribe(() => {
    if (session.getAccessToken() === "t2") refreshed();
  });
  server.use(
    http.get("*/api/staff", async ({ request }) => {
      if (request.headers.get("authorization") === "Bearer t2") return HttpResponse.json([]);
      await afterRefresh; // this one was sent with t1 too, but is slower to answer
      return expired();
    }),
  );
  refreshGives("t2");
  const c = client();
  const results = await Promise.all([c.GET("/api/me"), c.GET("/api/staff")]);
  expect(results.map((r) => r.response.status)).toEqual([200, 200]);
  expect(refreshCalls).toBe(1);
});

it("shares a request's renewal with a renewSession call made while it runs", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  let renewed: Promise<string | null> | undefined;
  server.use(
    http.post("*/api/auth/refresh", () => {
      refreshCalls++;
      renewed ??= renewSession(session, baseUrl, lock); // the app renews while the request's refresh is out
      return HttpResponse.json({ accessToken: "t2", refreshToken: null });
    }),
  );
  const { response } = await client().GET("/api/me");
  expect(response.status).toBe(200);
  await expect(renewed).resolves.toBe("t2");
  expect(refreshCalls).toBe(1);
  expect(session.getAccessToken()).toBe("t2");
});

it("takes the cross-tab lock around every refresh", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  refreshGives("t2");
  await client().GET("/api/me");
  expect(lockNames).toEqual(["vcare-session-refresh"]);
});

it("retries only once, and returns a second 401 as it came", async () => {
  session.setAccessToken("t1");
  let calls = 0;
  server.use(
    http.get("*/api/me", () => {
      calls++;
      return expired();
    }),
  );
  refreshGives("t2");
  const { response } = await client().GET("/api/me");
  expect(response.status).toBe(401);
  expect(calls).toBe(2);
  expect(refreshCalls).toBe(1);
  expect(onSignedOut).not.toHaveBeenCalled();
});

it("signs out when the refresh is refused", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  refreshRefused();
  const { response } = await client().GET("/api/me");
  expect(response.status).toBe(401);
  expect(session.getAccessToken()).toBeNull();
  expect(onSignedOut).toHaveBeenCalledOnce();
});

it("signs out once when requests in flight together are all refused", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  acceptsOnly("t2", "/api/staff", []);
  refreshRefused();
  const c = client();
  const results = await Promise.all([c.GET("/api/me"), c.GET("/api/staff")]);
  expect(results.map((r) => r.response.status)).toEqual([401, 401]);
  expect(refreshCalls).toBe(1);
  expect(onSignedOut).toHaveBeenCalledOnce();
});

it("doesn't bring a session back that was signed out while the refresh ran", async () => {
  session.setAccessToken("t1");
  acceptsOnly("t2", "/api/me", me);
  server.use(
    http.post("*/api/auth/refresh", () => {
      refreshCalls++;
      session.setAccessToken(null); // the user signs out before the refresh comes back
      return HttpResponse.json({ accessToken: "t2", refreshToken: null });
    }),
  );
  const { response } = await client().GET("/api/me");
  expect(response.status).toBe(401);
  expect(session.getAccessToken()).toBeNull();
  expect(onSignedOut).not.toHaveBeenCalled();
});

it("never refreshes for a 401 from a sign-in route", async () => {
  refreshGives("t2");
  server.use(http.post("*/api/auth/login", () => problem(401, "Auth.InvalidCredentials")));
  const { error } = await client().POST("/api/auth/login", { body: { userName: "a", password: "b" } });
  expect(toProblem(401, error).code).toBe("Auth.InvalidCredentials");
  expect(refreshCalls).toBe(0);
});
