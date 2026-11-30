import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { LockFn } from "./lock";
import { createSessionStore, refreshAccessToken } from "./session";

const baseUrl = "http://localhost";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

it("keeps the token and tells subscribers when it changes", () => {
  const session = createSessionStore();
  const listener = vi.fn<() => void>();
  const unsubscribe = session.subscribe(listener);

  session.setAccessToken("t1");
  session.setAccessToken("t1");
  expect(session.getAccessToken()).toBe("t1");
  expect(listener).toHaveBeenCalledOnce();

  unsubscribe();
  session.setAccessToken(null);
  expect(session.getAccessToken()).toBeNull();
  expect(listener).toHaveBeenCalledOnce();
});

it("posts to refresh as the web client, with no body, while holding the refresh lock", async () => {
  let holding: string | null = null;
  const lock: LockFn = async (name, fn) => {
    holding = name;
    try {
      return await fn();
    } finally {
      holding = null;
    }
  };
  const seen: { method: string; client: string | null; body: string; heldLock: string | null }[] = [];
  server.use(
    http.post("*/api/auth/refresh", async ({ request }) => {
      seen.push({
        method: request.method,
        client: request.headers.get("x-vcare-client"),
        body: await request.text(),
        heldLock: holding,
      });
      return HttpResponse.json({ accessToken: "t2", refreshToken: null });
    }),
  );

  await expect(refreshAccessToken(baseUrl, lock)).resolves.toBe("t2");
  expect(seen).toEqual([{ method: "POST", client: "web", body: "", heldLock: "vcare-session-refresh" }]);
});

const runNow: LockFn = (_name, fn) => fn();

it("gives null when the refresh is refused", async () => {
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
  );
  await expect(refreshAccessToken(baseUrl, runNow)).resolves.toBeNull();
});

it("throws when the refresh fails for any other reason, so a passing outage doesn't sign anyone out", async () => {
  server.use(http.post("*/api/auth/refresh", () => new HttpResponse(null, { status: 503 })));
  await expect(refreshAccessToken(baseUrl, runNow)).rejects.toThrow("503");
});

it("shares one refresh between calls made while it's in flight", async () => {
  let calls = 0;
  server.use(
    http.post("*/api/auth/refresh", () => {
      calls++;
      return HttpResponse.json({ accessToken: `t${calls + 1}`, refreshToken: null });
    }),
  );
  const tokens = await Promise.all([
    refreshAccessToken(baseUrl, runNow),
    refreshAccessToken(baseUrl, runNow),
  ]);
  expect(tokens).toEqual(["t2", "t2"]);
  expect(calls).toBe(1);

  // Once it has settled, the next call refreshes again.
  await expect(refreshAccessToken(baseUrl, runNow)).resolves.toBe("t3");
});
