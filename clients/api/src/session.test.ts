import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import type { LockFn } from "./lock";
import { createSessionStore, refreshAccessToken, renewSession } from "./session";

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

it("gives null for any other refusal too, such as a 403", async () => {
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 403, code: "Auth.Forbidden" }, { status: 403 }),
    ),
  );
  await expect(refreshAccessToken(baseUrl, runNow)).resolves.toBeNull();
});

it("throws when the API is down or busy, so a passing outage doesn't sign anyone out", async () => {
  server.use(http.post("*/api/auth/refresh", () => new HttpResponse(null, { status: 503 })));
  await expect(refreshAccessToken(baseUrl, runNow)).rejects.toThrow("503");
  server.use(http.post("*/api/auth/refresh", () => new HttpResponse(null, { status: 429 })));
  await expect(refreshAccessToken(baseUrl, runNow)).rejects.toThrow("429");
});

it("throws when the request gets no answer at all", async () => {
  server.use(http.post("*/api/auth/refresh", () => HttpResponse.error()));
  await expect(refreshAccessToken(baseUrl, runNow)).rejects.toThrow();
});

it("gives up on a refresh after 10 seconds, as it does when there's no answer at all", async () => {
  // Stands in for the 10-second timer, so the test needn't wait for it.
  const timer = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timer.signal);
  onTestFinished(() => timeout.mockRestore());
  server.use(http.post("*/api/auth/refresh", () => new Promise<never>(() => undefined)));

  const refreshing = refreshAccessToken(baseUrl, runNow);
  await vi.waitFor(() => expect(timeout).toHaveBeenCalledWith(10_000));
  timer.abort(new DOMException("The refresh took too long.", "TimeoutError"));
  await expect(refreshing).rejects.toMatchObject({ name: "TimeoutError" });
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

it("stores the renewed token in the session, and clears it when the refresh is refused", async () => {
  const session = createSessionStore();
  session.setAccessToken("t1");
  server.use(
    http.post("*/api/auth/refresh", () => HttpResponse.json({ accessToken: "t2", refreshToken: null })),
  );
  await expect(renewSession(session, baseUrl, runNow)).resolves.toBe("t2");
  expect(session.getAccessToken()).toBe("t2");

  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
  );
  await expect(renewSession(session, baseUrl, runNow)).resolves.toBeNull();
  expect(session.getAccessToken()).toBeNull();
});

it("leaves the session as it is when the renewal fails, so a passing outage doesn't sign anyone out", async () => {
  const session = createSessionStore();
  session.setAccessToken("t1");
  server.use(http.post("*/api/auth/refresh", () => new HttpResponse(null, { status: 503 })));
  await expect(renewSession(session, baseUrl, runNow)).rejects.toThrow("503");
  expect(session.getAccessToken()).toBe("t1");
});

it("doesn't start a second refresh for a 401 that arrives after the refresh resolved but before the token was stored", async () => {
  const session = createSessionStore();
  session.setAccessToken("t1");
  let calls = 0;
  server.use(
    http.post("*/api/auth/refresh", () => {
      calls++;
      return HttpResponse.json({ accessToken: `t${calls + 1}`, refreshToken: null });
    }),
  );

  // What a 401 coming back at that moment does.
  const late: Promise<string | null>[] = [];
  const lateRenewal = () => late.push(renewSession(session, baseUrl, lock));

  // Once, just after the refresh's own single flight lets go of its result.
  let atLetGo: (() => void) | null = lateRenewal;
  const lock: LockFn = (_name, fn) => {
    const run = fn();
    queueMicrotask(() => {
      void run.then(() => {
        const call = atLetGo;
        atLetGo = null;
        call?.();
      });
    });
    return run;
  };

  const first = renewSession(session, baseUrl, lock);
  // The refresh now in flight: this joins it rather than starting another. Runs as it resolves.
  void refreshAccessToken(baseUrl, lock).then(lateRenewal);

  await expect(first).resolves.toBe("t2");
  expect(late).toHaveLength(2);
  await expect(Promise.all(late)).resolves.toEqual(["t2", "t2"]);
  expect(calls).toBe(1);
  expect(session.getAccessToken()).toBe("t2");
});

it("doesn't bring back a session that was signed out while the renewal ran", async () => {
  const session = createSessionStore();
  session.setAccessToken("t1");
  server.use(
    http.post("*/api/auth/refresh", () => {
      session.setAccessToken(null);
      return HttpResponse.json({ accessToken: "t2", refreshToken: null });
    }),
  );
  await expect(renewSession(session, baseUrl, runNow)).resolves.toBeNull();
  expect(session.getAccessToken()).toBeNull();
});
