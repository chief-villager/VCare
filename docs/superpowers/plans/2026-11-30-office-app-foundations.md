# Office app foundations (phase 2a) implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the office web app's foundations:
- the `clients/` workspace and its shared packages;
- every page that doesn't need residents: sign-in, password reset, email verification, accepting an invitation, registering a care home, and settings;
- the API serving the built app;
- CI, including an end-to-end smoke test against the real API.

**Architecture:**
- **Workspace.** A pnpm workspace under `clients/` holds three packages and the app:
  - `@vcare/domain`, for home-time formatting;
  - `@vcare/api`, the generated types and a typed client that handles the web session;
  - `@vcare/tokens`, the colours and type from the design, with an automated contrast check;
  - `@vcare/web`, the Vite and React app.
- **Hosting.** The API serves the built app from `wwwroot`, from the same address as `/api`.
- **Sign-in.**
  - The access token lives in memory only.
  - The refresh token is the `vcare_refresh` cookie from phase 1.
  - Refreshes are serialised across tabs with a Web Lock.

**Tech stack:** Node 22, pnpm 10, TypeScript 6.0, and these packages:
- React 19 and Vite 8;
- TanStack Router 1 (file routes) and TanStack Query 5;
- Tailwind CSS 4, Radix UI primitives and Lucide icons;
- React Hook Form 7 and Zod 4;
- i18next with react-i18next;
- openapi-typescript 7 and openapi-fetch 0.17;
- Vitest 5, Testing Library and MSW 3;
- Playwright 1.65 and @axe-core/playwright;
- Fontsource for Atkinson Hyperlegible Next and Mono.

**Spec:** `docs/superpowers/specs/2026-11-29-vcare-front-ends-design.md`. The relevant sections are:
- 4, the design rules;
- 5.1 to 5.9, how it's built;
- 6.1 and 6.2, the frame and signing in;
- 9, how it looks.

The API it builds on is phase 1, `docs/superpowers/plans/2026-11-30-api-for-the-office-app.md`, PR chief-villager/VCare#34. This branch is stacked on that one.

**Phase 2 is four plans, written one at a time:**

| | Covers |
|---|---|
| **2a** (this plan) | Foundations |
| **2b** | Residents: the seed script, the list, admitting a resident, the record's overview, allergies, absences and leaving, photos and documents, activity |
| **2c** | Medicines: orders, hold, restart and stop, the add-medicine wizard, the MAR chart, printing it and the contingency sheet |
| **2d** | Staff, care plans and visits |

## Global constraints

- **Node and pnpm.**
  - Node 22: `.nvmrc` holds `22`, and `engines.node` is `>=22.12`.
  - pnpm `10.34.9`, pinned through the root `package.json` `packageManager` field.
  - Run it locally as `corepack pnpm …`. The machine's global pnpm is 9 and must not be used.
- **TypeScript `~6.0`.** typescript-eslint 8 supports TypeScript below 6.1, and TypeScript 7 is out of range.
- **Dependency versions.**
  - Add every other dependency at its current major (for example `corepack pnpm add react@^19`) and commit `pnpm-lock.yaml`.
  - If a package's API differs from what you expect, read that package's own docs or changelog in `node_modules`. Don't downgrade it.
- **Package names and folders.** `clients/domain` is `@vcare/domain`, `clients/api` is `@vcare/api`, `clients/tokens` is `@vcare/tokens`, and `clients/web` is `@vcare/web`.
- **Session security.**
  - The access token is never written to `localStorage`, `sessionStorage`, IndexedDB or a cookie the app can read. It lives in memory.
  - Every API request sends `X-VCare-Client: web` and `credentials: "same-origin"`.
- **Times go through `@vcare/domain`.** Every time on screen is formatted by `formatHomeTime` (a wall-clock time from the API) or `formatInstant` (a UTC time ending in `Z`, shown in the home's zone). Nothing formats a date with the device's time zone.
- **Copy.**
  - All user-facing text goes through i18next: `t("…")`, with keys in `clients/web/src/i18n/en-GB.json`.
  - Use plain words and a 24-hour clock, with dates like `3 Feb 1940`.
  - Buttons name the action, for example "Sign in", "Send link" or "Save changes", never "OK" or "Submit".
- **Design rules.**
  - Never use colour alone; pair it with an icon and words.
  - Visible keyboard focus everywhere.
  - Pages pass axe with no serious or critical violations.
  - Respect `prefers-reduced-motion`.
- **No third-party requests at run time.** Fonts are bundled, and there is no analytics or CDN.
- **Error messages.** Problem details from the API are shown through `messageForProblem(problem)` in `clients/web/src/lib/problems.ts`, which maps `code` to an i18n key. An unknown code shows the API's `detail`, or a generic message when there is none.
- **Commands.**
  - Unit and component tests: `corepack pnpm -r run test`.
  - The end-to-end suite: `scripts/e2e.sh`, which needs Docker and the .NET 10 SDK.
- **Commits.** Commits made by an agent end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review focus

1. **The device's time zone differs from the home's.** A laptop on New York time in a London home must still show London time. Every time test runs with `TZ=Pacific/Auckland` (Tasks 1 and 4).
2. **Two requests, or two tabs, get a 401 at the same moment.** There must be exactly one refresh at a time. Refresh rotates the token, and parallel refreshes end the session (Task 2).
3. **A page reload.**
   - With a valid cookie, the user stays signed in.
   - With an expired cookie, the user lands on sign-in.
   - Either way the app never loops calling refresh (Task 4).
4. **An emailed link opened twice, or a page mounted twice (React StrictMode).** The verification call runs once. A link that's used or expired shows what to do next (Task 5).
5. **A mistyped API path.** `GET /api/whatever` must come back 404, not the app's `index.html`, or a client would parse HTML as JSON (Task 8).

---

### Task 1: The workspace, and time on the home's clock

**Files:**
- Create: `clients/package.json`, `clients/pnpm-workspace.yaml`, `clients/tsconfig.base.json`, `clients/eslint.config.js`, `clients/.prettierrc.json`, `.nvmrc`
- Create: `clients/domain/package.json`, `clients/domain/tsconfig.json`, `clients/domain/vitest.config.ts`
- Create: `clients/domain/src/time.ts`, `clients/domain/src/index.ts`
- Test: `clients/domain/src/time.test.ts`
- Modify: `.gitignore` (`node_modules/`, `clients/**/dist/`, `clients/web/test-results/`, `clients/web/playwright-report/`)

**Interfaces:**
- Produces, in `@vcare/domain`:
  - `formatHomeTime(wallClock: string, style: "time" | "date" | "dateTime"): string`. It formats an API wall-clock value such as `"2026-11-30T08:05:00"` with no zone conversion. It throws `Error("Expected a wall-clock time without an offset")` if the value ends in `Z` or carries an offset.
  - `formatInstant(utc: string, timeZone: string, style: "time" | "date" | "dateTime"): string`. It formats a `Z` or offset instant in the named IANA zone. It throws `Error("Expected a UTC time ending in Z or an offset")` when the value has neither.
  - `nowInZone(timeZone: string, now?: Date): { date: string; time: string }`, for the header clock, for example `{ date: "30 Nov 2026", time: "10:42" }`.
  - `zoneLabel(timeZoneId: string): string`. It returns `"UK time"` for `Europe/London`. Otherwise it takes the last segment with underscores turned into spaces and adds " time", so `America/New_York` becomes `"New York time"` and `UTC` becomes `"UTC time"`.
  - Formats:
    - `"time"` is `HH:mm`, 24-hour;
    - `"date"` is `d MMM yyyy` in en-GB, for example `3 Feb 1940`;
    - `"dateTime"` is `d MMM yyyy, HH:mm`.
  - Built on `Intl.DateTimeFormat("en-GB", …)` with an explicit `timeZone`. No date library.
- Produces, at the workspace root: the scripts `lint`, `typecheck` and `test`, which run in every package (`pnpm -r run …`).

- [ ] **Step 1: Create the workspace**
  - Root `package.json`: `"private": true`, `"packageManager": "pnpm@10.34.9"`, `"engines": { "node": ">=22.12" }`.
  - `pnpm-workspace.yaml` lists `domain`, `api`, `tokens` and `web`.
  - `tsconfig.base.json` sets `strict`, `noUncheckedIndexedAccess`, `module` `"ESNext"`, `moduleResolution` `"Bundler"`, `target` `"ES2022"`, `verbatimModuleSyntax` and `isolatedModules`.
  - ESLint flat config, using `typescript-eslint` recommended-type-checked, `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y` for `web`.
  - Prettier with `printWidth` 110 and `singleQuote` false.

- [ ] **Step 2: Write the failing tests**

`clients/domain/vitest.config.ts` sets `test.env.TZ = "Pacific/Auckland"`, so every assertion proves the device zone isn't used.

```ts
import { describe, expect, it } from "vitest";
import { formatHomeTime, formatInstant, nowInZone, zoneLabel } from "./time";

describe("formatHomeTime", () => {
  it("shows a wall-clock time exactly as the API sent it", () => {
    expect(formatHomeTime("2026-11-30T08:05:00", "time")).toBe("08:05");
    expect(formatHomeTime("1940-02-03T00:00:00", "date")).toBe("3 Feb 1940");
    expect(formatHomeTime("2026-11-30T20:00:00", "dateTime")).toBe("30 Nov 2026, 20:00");
  });
  it("refuses a UTC time, so the two kinds can't be mixed up", () => {
    expect(() => formatHomeTime("2026-11-30T08:05:00Z", "time")).toThrow("Expected a wall-clock time without an offset");
    expect(() => formatHomeTime("2026-11-30T08:05:00+01:00", "time")).toThrow();
  });
});

describe("formatInstant", () => {
  it("shows a UTC time on the home's clock, summer and winter", () => {
    expect(formatInstant("2026-07-01T07:30:00Z", "Europe/London", "time")).toBe("08:30");
    expect(formatInstant("2026-12-01T07:30:00Z", "Europe/London", "time")).toBe("07:30");
    expect(formatInstant("2026-12-01T23:30:00Z", "Europe/London", "date")).toBe("1 Dec 2026");
  });
  it("refuses a time with no zone", () => {
    expect(() => formatInstant("2026-12-01T07:30:00", "Europe/London", "time")).toThrow("Expected a UTC time ending in Z or an offset");
  });
});

it("reads the clock in the home's zone, not the device's", () => {
  expect(nowInZone("Europe/London", new Date("2026-07-01T09:42:10Z"))).toEqual({ date: "1 Jul 2026", time: "10:42" });
});

it("names the zone the way a carer would say it", () => {
  expect(zoneLabel("Europe/London")).toBe("UK time");
  expect(zoneLabel("America/New_York")).toBe("New York time");
  expect(zoneLabel("UTC")).toBe("UTC time");
});
```

- [ ] **Step 3: Run them and watch them fail**

Run: `cd clients && corepack pnpm install && corepack pnpm --filter @vcare/domain test`
Expected: FAIL, because `./time` doesn't exist.

- [ ] **Step 4: Implement `clients/domain/src/time.ts` and export it from `index.ts`**

Build every format from `Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", … })` parts. For a wall-clock value, parse the numbers and format them with `timeZone: "UTC"` from `Date.UTC(...)`, so no conversion happens.

- [ ] **Step 5: Run them and watch them pass, then run lint and typecheck**

Run: `corepack pnpm --filter @vcare/domain test && corepack pnpm -r run lint && corepack pnpm -r run typecheck`
Expected: PASS, with no lint errors.

- [ ] **Step 6: Commit**

```bash
git add .nvmrc .gitignore clients
git commit -m "Start the clients workspace with home-time formatting" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The typed API client and the web session

**Files:**
- Create: `clients/api/package.json` (script `generate`: `openapi-typescript "../../postman/specs/VCare.Api | v1/index.json" -o src/schema.d.ts`), `clients/api/tsconfig.json`, `clients/api/vitest.config.ts`
- Create: `clients/api/src/schema.d.ts` (generated, committed), `clients/api/src/session.ts`, `clients/api/src/lock.ts`, `clients/api/src/client.ts`, `clients/api/src/problem.ts`, `clients/api/src/index.ts`
- Test: `clients/api/src/client.test.ts`, `clients/api/src/problem.test.ts`

**Interfaces:**
- Produces, in `@vcare/api`:
  - `type paths`, `type components`: re-exported from `schema.d.ts`.
  - `interface SessionStore { getAccessToken(): string | null; setAccessToken(token: string | null): void; subscribe(listener: () => void): () => void }`
  - `createSessionStore(): SessionStore`, which keeps the token in memory only.
  - `type LockFn = <T>(name: string, fn: () => Promise<T>) => Promise<T>`
  - `browserLock: LockFn`, which uses `navigator.locks.request(name, fn)` when present, and an in-memory mutex otherwise.
  - `const REFRESH_LOCK = "vcare-session-refresh"`
  - `refreshAccessToken(baseUrl: string, lock: LockFn): Promise<string | null>`. It sends `POST {baseUrl}/api/auth/refresh` with `X-VCare-Client: web`, no body and `credentials: "same-origin"`, inside `lock(REFRESH_LOCK, …)`. It returns `accessToken` on 200 and null on 401.
  - `createApiClient(options: { baseUrl?: string; session: SessionStore; lock?: LockFn; onSignedOut?: () => void }): Client<paths>`, an openapi-fetch client with middleware:
    - It adds `X-VCare-Client: web`, and `Authorization: Bearer …` when there's a token.
    - On a 401 from any path outside `/api/auth/`, it refreshes once and retries the request once with the new token. Concurrent 401s in one tab share one refresh promise.
    - If the refresh returns null, it clears the session, calls `onSignedOut`, and returns the original 401.
  - `interface ApiProblem { status: number; code: string | null; title: string; detail: string | null }`
  - `toProblem(status: number, body: unknown): ApiProblem`, which reads `code`, `title` and `detail` from problem details, with null for any missing field.

- [ ] **Step 1: Generate the types**

Run: `cd clients && corepack pnpm --filter @vcare/api generate`
Expected: `src/schema.d.ts` is written and includes `"/api/me"`, `"/api/staff"` and `components["schemas"]["ProblemDetails"]`.

- [ ] **Step 2: Write the failing tests**

Use MSW's `setupServer` with `http.post("*/api/auth/refresh", …)` and similar handlers. The client gets `baseUrl: "http://localhost"` and a `lock` that records its calls and runs `fn` in order.

```ts
it("sends the web header and the access token on every request", async () => {
  const seen: Headers[] = [];
  server.use(http.get("*/api/me", ({ request }) => { seen.push(request.headers); return HttpResponse.json(me); }));
  const session = createSessionStore(); session.setAccessToken("t1");
  await createApiClient({ baseUrl, session, lock }).GET("/api/me");
  expect(seen[0]!.get("x-vcare-client")).toBe("web");
  expect(seen[0]!.get("authorization")).toBe("Bearer t1");
});

it("refreshes once on a 401, retries with the new token, and returns the retried response", async () => {
  // /api/me answers 401 to "t1" and 200 to "t2"; /api/auth/refresh answers { accessToken: "t2", refreshToken: null }
  const { data } = await client.GET("/api/me");
  expect(data?.firstName).toBe("Ada");
  expect(refreshCalls).toBe(1);
  expect(session.getAccessToken()).toBe("t2");
});

it("shares one refresh between requests that fail at the same moment", async () => {
  await Promise.all([client.GET("/api/me"), client.GET("/api/staff"), client.GET("/api/carehome/me")]);
  expect(refreshCalls).toBe(1);
});

it("takes the cross-tab lock around every refresh", async () => {
  await client.GET("/api/me");
  expect(lockNames).toEqual(["vcare-session-refresh"]);
});

it("signs out when the refresh is refused", async () => {
  // refresh answers 401 { code: "Auth.NoRefreshToken" }
  const { response } = await client.GET("/api/me");
  expect(response.status).toBe(401);
  expect(session.getAccessToken()).toBeNull();
  expect(onSignedOut).toHaveBeenCalledOnce();
});

it("never refreshes for a 401 from a sign-in route", async () => {
  // login answers 401 { code: "Auth.InvalidCredentials" }
  const { error } = await client.POST("/api/auth/login", { body: { userName: "a", password: "b" } });
  expect(toProblem(401, error).code).toBe("Auth.InvalidCredentials");
  expect(refreshCalls).toBe(0);
});
```

In `problem.test.ts`:
- `toProblem(404, { title: "Not Found", status: 404, detail: "x", code: "Patients.NotFound" })` reads all three fields.
- `toProblem(500, "oops")` gives `{ status: 500, code: null, title: "Error", detail: null }`.

- [ ] **Step 3: Run them and watch them fail**

Run: `corepack pnpm --filter @vcare/api test`
Expected: FAIL, because the modules don't exist.

- [ ] **Step 4: Implement `session.ts`, `lock.ts`, `client.ts` and `problem.ts`**

The retry clones the original `Request` before sending, so the body can be sent again. The in-tab single flight is a module-level `Promise<string | null> | null`, which clears when it settles.

- [ ] **Step 5: Run them and watch them pass, then check the types are current**

Run: `corepack pnpm --filter @vcare/api test && corepack pnpm --filter @vcare/api generate && git diff --exit-code clients/api/src/schema.d.ts`
Expected: PASS and no diff.

- [ ] **Step 6: Commit**

```bash
git add clients
git commit -m "Add the typed API client that keeps the web session in memory" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Design tokens with a contrast check

**Files:**
- Create: `clients/tokens/package.json` (script `build`: `node scripts/write-css.mjs`, which writes `tokens.css` from `src/tokens.ts`), `clients/tokens/src/tokens.ts`, `clients/tokens/src/contrast.ts`, `clients/tokens/scripts/write-css.mjs`, `clients/tokens/tokens.css` (generated, committed), `clients/tokens/fonts.css`
- Test: `clients/tokens/src/tokens.test.ts`

**Interfaces:**
- Produces:
  - `tokens.light` and `tokens.dark`: `Record<TokenName, string>` of hex colours.
  - `TokenName` is:
    - `bg`, `surface`, `sunk`, `text`, `textMuted`, `border`, `controlBorder`;
    - `accent`, `accentSoft`, `onAccent`;
    - `given`, `givenBg`, `due`, `dueBg`, `missed`, `missedBg`, `away`, `awayBg`, `inactive`, `inactiveBg`;
    - `bannerBg`, `bannerFg`.
  - Values are the spec's section 9 table, plus:
    - `sunk`: light `#EEF2F4`, dark `#1A2731`;
    - `accentSoft`: light `#E2F1EF`, dark `#143331`;
    - `onAccent`: light `#FFFFFF`, dark `#0E161C`;
    - `bannerBg`: light `#B3261E`, dark `#8C1D18`;
    - `bannerFg`: `#FFFFFF` in both;
    - `controlBorder`, for input and checkbox outlines, which WCAG 1.4.11 requires at 3:1: light `#6B7A86`, dark `#7F8E99`.
  - `contrast(a: string, b: string): number`, the WCAG relative-luminance ratio.
  - `tokens.css` declares `--vc-<kebab-name>` custom properties:
    - light values on `:root`;
    - dark values under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } }`, and again under `:root[data-theme="dark"]`;
    - `color-scheme: dark` in both dark blocks.
  - `fonts.css` imports `@fontsource/atkinson-hyperlegible-next` (weights 400, 600 and 700) and `@fontsource/atkinson-hyperlegible-mono` (400 and 600). It declares `--vc-font-text: "Atkinson Hyperlegible Next", system-ui, sans-serif` and `--vc-font-mono: "Atkinson Hyperlegible Mono", ui-monospace, monospace`.

- [ ] **Step 1: Write the failing tests**

```ts
const textPairs: [TokenName, TokenName][] = [
  ["text", "bg"], ["text", "surface"], ["textMuted", "bg"], ["textMuted", "surface"],
  ["accent", "bg"], ["accent", "surface"], ["onAccent", "accent"], ["bannerFg", "bannerBg"],
  ["given", "givenBg"], ["due", "dueBg"], ["missed", "missedBg"], ["away", "awayBg"], ["inactive", "inactiveBg"],
];
for (const theme of ["light", "dark"] as const)
  for (const [fg, bg] of textPairs)
    it(`${theme}: ${fg} on ${bg} reads at 4.5:1 or better`, () =>
      expect(contrast(tokens[theme][fg], tokens[theme][bg])).toBeGreaterThanOrEqual(4.5));

for (const theme of ["light", "dark"] as const)
  it(`${theme}: control borders stand out at 3:1 or better`, () =>
    expect(contrast(tokens[theme].controlBorder, tokens[theme].surface)).toBeGreaterThanOrEqual(3));

it("computes the WCAG ratio", () => expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 1));
it("the committed CSS matches the tokens", async () =>
  expect(await readFile("tokens.css", "utf8")).toBe(renderCss(tokens)));
```

`renderCss` is exported from `scripts/write-css.mjs` (or a shared `src/render.ts` that the script imports), so the test and the build share one renderer.

- [ ] **Step 2: Run them and watch them fail**

Run: `corepack pnpm --filter @vcare/tokens test`
Expected: FAIL, because the modules are missing.

- [ ] **Step 3: Implement**

If a spec colour fails its pair, change that value in `tokens.ts`, keeping its hue. Don't loosen the test. Report every value you changed.

- [ ] **Step 4: Build the CSS, then run the tests and watch them pass**

Run: `corepack pnpm --filter @vcare/tokens build && corepack pnpm --filter @vcare/tokens test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add clients
git commit -m "Add the design tokens and check every colour pair's contrast" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The office app's shell and session

**Files:**
- Create: `clients/web/package.json`, `clients/web/vite.config.ts`, `clients/web/tsconfig.json`, `clients/web/index.html`, `clients/web/vitest.config.ts`, `clients/web/src/main.tsx`, `clients/web/src/styles.css`
- Create: `clients/web/src/i18n/index.ts`, `clients/web/src/i18n/en-GB.json`
- Create: `clients/web/src/lib/api.ts`, `clients/web/src/lib/session.tsx`, `clients/web/src/lib/problems.ts`, `clients/web/src/lib/idle.ts`
- Create: `clients/web/src/routes/__root.tsx`, `clients/web/src/routes/_app.tsx`, `clients/web/src/routes/_app/index.tsx`, `clients/web/src/routes/carer-app.tsx`
- Create: `clients/web/src/components/AppFrame.tsx`, `clients/web/src/components/HomeClock.tsx`, `clients/web/src/components/UtcBanner.tsx`, `clients/web/src/components/IdleWarning.tsx`
- Test: `clients/web/src/test/setup.ts` (MSW server and Testing Library), `clients/web/src/test/render.tsx` (`renderApp(path)` renders a route with a fresh router, query client and session; later tasks add `signInAs(userName, password)` and `fillPasswords(password)` here), `clients/web/src/app.test.tsx`

**Interfaces:**
- Consumes: `createApiClient`, `createSessionStore`, `browserLock`, `refreshAccessToken` and `toProblem` from `@vcare/api`; `nowInZone` and `zoneLabel` from `@vcare/domain`; `tokens.css` and `fonts.css` from `@vcare/tokens`.
- Produces:
  - `clients/web/src/lib/session.tsx`:
    - `SessionProvider`, which on mount calls `refreshAccessToken` once. If that gives a token, it loads `GET /api/me`; otherwise the user is signed out.
    - `useSession(): { status: "loading" | "signedOut" | "signedIn"; me: Me | null; signIn(userName: string, password: string): Promise<ApiProblem | null>; signOut(): Promise<void> }`, where `type Me = components["schemas"]["MeResponse"]`.
    - `signIn` posts `/api/auth/login`, stores the token, and loads `/api/me`.
    - `signOut` posts `/api/auth/logout`, clears the token, and clears the query cache.
  - Routes:
    - `/_app/` is the signed-in layout. It redirects to `/sign-in?redirect=…` when signed out, and to `/carer-app` when `me.role` is not Admin (compared ignoring case).
    - `/_app/index` is the home page: a welcome card and the setup checklist from spec 6.2, as text. The pages it names arrive in 2b to 2d.
    - `/carer-app` reads "VCare's office app is for managers and administrators. Use the carer app on your phone or tablet.", with a Sign out button.
  - `AppFrame`:
    - a header with the home's name;
    - `HomeClock`, which shows `nowInZone(me.careHome.timeZoneId).time` and `zoneLabel(...)` and updates every 15 seconds;
    - a user menu with the person's name, role and Sign out;
    - a sidebar with Home and Settings in this milestone, which collapses into a "Menu" button below 900 px wide;
    - a skip-to-content link.
  - `UtcBanner` shows when `me.careHome.timeZoneId === "UTC"`: "Your home's clock is set to UTC. Set it to your local time zone." It links to `/settings`.
  - `useIdleSignOut({ warnAfterMs: 29 * 60_000, signOutAfterMs: 30 * 60_000 })`. Pointer, keyboard and visibility events reset it. It shows `IdleWarning` ("You'll be signed out in 1 minute", with a "Stay signed in" button) and then calls `signOut()`.
  - Vite dev proxy: `/api` and `/health` go to `process.env.VITE_API_ORIGIN ?? "https://localhost:7443"`, with `secure: false`.
  - `vitest.config.ts` uses `environment: "jsdom"` and `env.TZ: "Pacific/Auckland"`.

- [ ] **Step 1: Scaffold the app**

1. Set up Vite with `@vitejs/plugin-react`, `@tanstack/router-plugin/vite` (file routes) and `@tailwindcss/vite`.
2. In `styles.css`, use `@import "tailwindcss"`, `@import "@vcare/tokens/tokens.css"` and `@import "@vcare/tokens/fonts.css"`, then a `@theme` block that maps the `--vc-*` variables to Tailwind colours and fonts. The same block sets the spec's type scale: `text-sm` 14px, `text-base` 16px, `text-lg` 20px, `text-xl` 24px and `text-2xl` 32px.
3. Use `<html lang="en-GB">`, and set the body background and text from the tokens.

Then run `corepack pnpm --filter @vcare/web build`.
Expected: the build succeeds.

- [ ] **Step 2: Write the failing tests** in `app.test.tsx`, with MSW handlers for refresh, `/api/me` and logout

```tsx
it("sends a signed-out visitor to sign in", async () => {
  // refresh → 401 { code: "Auth.NoRefreshToken" }
  renderApp("/");
  expect(await screen.findByRole("heading", { name: "Sign in to VCare" })).toBeVisible();
});

it("keeps a signed-in admin signed in across a reload, with the home's clock", async () => {
  vi.setSystemTime(new Date("2026-07-01T09:42:10Z"));   // the device is on Auckland time
  // refresh → 200 { accessToken: "t" }; /api/me → Ada, Admin, Rosewood House, Europe/London
  renderApp("/");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(screen.getByText("10:42")).toBeVisible();
  expect(screen.getByText("UK time")).toBeVisible();
});

it("calls refresh once on load, never in a loop", async () => {
  // refresh → 401
  renderApp("/");
  await screen.findByRole("heading", { name: "Sign in to VCare" });
  expect(refreshCalls).toBe(1);
});

it("sends a carer to the carer app", async () => {
  // /api/me → role "Carer"
  renderApp("/");
  expect(await screen.findByText(/Use the carer app on your phone or tablet/)).toBeVisible();
});

it("warns about a clock still on UTC", async () => {
  // /api/me → timeZoneId "UTC"
  renderApp("/");
  expect(await screen.findByRole("link", { name: /Set it to your local time zone/ })).toHaveAttribute("href", "/settings");
});

it("warns at 29 idle minutes and signs out at 30", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderApp("/");
  await screen.findByText("Rosewood House");
  await vi.advanceTimersByTimeAsync(29 * 60_000);
  expect(screen.getByText("You'll be signed out in 1 minute")).toBeVisible();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(logoutCalls).toBe(1);
  expect(await screen.findByRole("heading", { name: "Sign in to VCare" })).toBeVisible();
});

it("signs out from the user menu", async () => {
  renderApp("/");
  await userEvent.click(await screen.findByRole("button", { name: /Ada/ }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(logoutCalls).toBe(1);
});
```

The sign-in heading comes from Task 5's page. In this task, a minimal `/sign-in` route that only renders that heading is enough for these tests. Task 5 builds the real page in place.

- [ ] **Step 3: Run them and watch them fail**

Run: `corepack pnpm --filter @vcare/web test`
Expected: FAIL.

- [ ] **Step 4: Implement the session, the guards, the frame, the clock, the banner and the idle sign-out**

- [ ] **Step 5: Run them and watch them pass, then run lint, typecheck and build**

- [ ] **Step 6: Commit**

```bash
git add clients
git commit -m "Add the office app's shell, session and home clock" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Signing in, and the pages emailed links open

**Files:**
- Create: `clients/web/src/routes/_signedOut.tsx`, the layout for signed-out pages. It redirects a signed-in admin to `/`.
- Create: `clients/web/src/routes/_signedOut/sign-in.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `verify-email.tsx`, `accept-invite.tsx`
- Create: `clients/web/src/components/PasswordFields.tsx`, a new password and its confirmation, with the rules hint.
- Modify: `clients/web/src/lib/problems.ts`, `clients/web/src/i18n/en-GB.json`
- Test: `clients/web/src/routes/_signedOut/*.test.tsx`

**Interfaces:**
- Consumes: `useSession().signIn`, the API client, `toProblem`.
- Produces: the routes below, with these exact messages. Each error message maps from a `code` in `messageForProblem`.
  - **`/sign-in`.**
    - The heading is "Sign in to VCare". The fields are Username and Password, and the button is "Sign in".
    - On success it goes to the `redirect` search parameter if that's a same-origin path, and to `/` otherwise.
    - Messages:
      - `Auth.InvalidCredentials`: "That username and password don't match."
      - `Auth.LockedOut`: "Too many wrong passwords. Try again in 15 minutes."
      - `Auth.Deactivated`: "This account has been closed. Ask your manager if you think that's wrong."
      - `Auth.EmailNotConfirmed`: "Confirm your email address first." It shows an Email field and a "Send the link again" button, which posts `/api/auth/verify-email/resend { email }` and then says "If that address needs confirming, we've sent a new link."
      - Status 429: "Too many attempts from this device. Wait a minute, then try again."
    - Links: "Forgotten your password?" and "Register a care home".
  - **`/forgot-password`.** The field is Email and the button is "Send link". It posts `/api/auth/forgot-password { email }` and then always says "If an account uses that address, we've sent a link to reset the password."
  - **`/reset-password?email=…&token=…`.**
    - Fields: `PasswordFields`, with the button "Set new password". It posts `/api/auth/Reset_password { email, token, password }`.
    - On success it goes to `/sign-in?notice=password-reset`, which shows "Your password is changed. Sign in with it now."
    - `Auth.InvalidResetLink`: "This link has expired or has been used. Ask for a new one.", with a link to `/forgot-password`.
    - `Auth.PasswordRejected`: shows `detail`.
  - **`/verify-email?email=…&token=…`.**
    - On mount it calls `GET /api/auth/verify-email` with that query, exactly once even when mounted twice. A ref guard handles that.
    - Success: "Your email is confirmed. You can sign in now.", with a link to `/sign-in`.
    - `Auth.InvalidVerificationLink`: "This link has expired or has been used.", plus the resend form.
  - **`/accept-invite?email=…&token=…`.**
    - The heading is "Set your password", and the button is "Set password and continue". It posts `/api/auth/accept-invite { email, token, password }`.
    - On success it goes to `/sign-in?notice=invite-accepted`: "Your password is set. Sign in with the username in your invitation email."
    - `Auth.InvalidInvitation`: "This invitation has expired or has been used. Ask your manager to invite you again."
  - **`PasswordFields`.**
    - The hint reads "At least 6 characters, with an upper-case letter, a lower-case letter, a number and a symbol." These are Identity's defaults; the server stays the authority.
    - Zod checks the same rules, and that the confirmation matches: "The two passwords don't match."
  - Every form disables its button while saving and labels every field.

- [ ] **Step 1: Write the failing tests**

Write one test per message above: give the MSW handler the code, submit, and assert the exact text. Also include these:

```tsx
it("confirms an email once, even when the page mounts twice", async () => {
  render(<StrictMode>{app("/verify-email?email=a%40b.test&token=tok")}</StrictMode>);
  expect(await screen.findByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  expect(verifyCalls).toBe(1);
});

it("only follows a redirect inside the app", async () => {
  renderApp("/sign-in?redirect=https%3A%2F%2Fevil.example%2F");
  await signInAs("ada", "Passw0rd!");
  expect(router.state.location.pathname).toBe("/");
});

it("sends exactly what the API expects to accept an invitation", async () => {
  renderApp("/accept-invite?email=ola%2Bnew%40staff.test&token=a%2Fb%2Bc");
  await fillPasswords("Chosen!Passw0rd");
  await userEvent.click(screen.getByRole("button", { name: "Set password and continue" }));
  expect(lastBody).toEqual({ email: "ola+new@staff.test", token: "a/b+c", password: "Chosen!Passw0rd" });
});
```

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Implement the pages and the code-to-message map**

- [ ] **Step 4: Run them and watch them pass, then run lint and typecheck**

- [ ] **Step 5: Commit**

```bash
git add clients
git commit -m "Add sign-in and the pages that emailed links open" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Registering a care home

**Files:**
- Create: `clients/web/src/routes/_signedOut/register.tsx`, `clients/web/src/components/TimeZoneField.tsx`
- Modify: `clients/web/src/lib/problems.ts`, `clients/web/src/i18n/en-GB.json`
- Test: `clients/web/src/routes/_signedOut/register.test.tsx`

**Interfaces:**
- Produces:
  - **`/register`**, a two-step wizard. A progress line reads "Step 1 of 2: Your care home" and "Step 2 of 2: The first administrator".
    - **Step 1 fields:** Name, Address, Email, Time zone, and a required checkbox, "I've checked the time zone. Dose times will follow this clock."
    - **Step 2 fields:** First name, Last name, Email, Phone, Address, Username, and `PasswordFields`. The button is "Register care home".
    - **Submit** posts `/api/carehome { careHome: { name, address, email, timeZoneId }, admin: { firstName, lastName, email, phoneNumber, address, userName, password } }`.
    - **On 201** it shows "Check your email. We've sent a link to {admin email}. Open it to confirm your address, then sign in."
  - **Error mapping:**
    - `Auth.EmailRegistered` puts "An account already uses this email." on the admin's Email field.
    - `Auth.UsernameTaken` puts "That username is taken." on Username.
    - `CareHomes.InvalidTimeZone` puts "Choose a time zone from the list." on Time zone, and returns to step 1.
    - Status 429: "Too many registrations from this device. Wait 15 minutes, then try again."
  - **`TimeZoneField`:** a searchable select over `Intl.supportedValuesOf("timeZone")`, defaulting to `Europe/London`. Each option shows the zone and its current time, for example "Europe/London (10:42 now)".

- [ ] **Step 1: Write the failing tests**
  - Step 1 won't continue until the time zone checkbox is ticked.
  - Required fields and email format block each step, with field-level messages.
  - The posted body equals the exact nested shape above.
  - Each error code lands on its field.
  - The success page names the admin's email.

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run them and watch them pass**

- [ ] **Step 5: Commit**

```bash
git add clients
git commit -m "Add registering a care home" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The care home's settings

**Files:**
- Create: `clients/web/src/routes/_app/settings.tsx`
- Modify: `clients/web/src/components/AppFrame.tsx` (the Settings link is active), `clients/web/src/i18n/en-GB.json`
- Test: `clients/web/src/routes/_app/settings.test.tsx`

**Interfaces:**
- Consumes: `GET /api/carehome/me` and `PUT /api/carehome/me` with `{ name?, address?, email?, timeZoneId? }`; `TimeZoneField`.
- Produces:
  - **`/settings`:** the heading is "Care home settings". The fields are Name, Address, Email and Time zone, and the button is "Save changes".
  - **Saving** sends only the fields that changed.
  - **A changed time zone** first opens a dialog: "Change the home's clock to {zone}? From now on, which doses are due, which are missed, and when absences start will follow this clock." The buttons are "Change the clock" and "Keep {old zone}".
  - **After saving** it invalidates the `me` and care-home queries, so the header clock and the UTC banner update, and says "Settings saved."

- [ ] **Step 1: Write the failing tests**
  - It loads the current values.
  - Changing only the name sends `{ name }`.
  - A zone change needs the dialog's confirmation, and "Keep …" sends nothing.
  - After moving from `UTC` to `Europe/London`, the UTC banner is gone.

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run them and watch them pass**

- [ ] **Step 5: Commit**

```bash
git add clients
git commit -m "Add the care home's settings, with a confirmed clock change" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The API serves the office app

**Files:**
- Create: `src/VCare.Api/Hosting/OfficeApp.cs`
- Modify: `src/VCare.Api/Program.cs` (calls it)
- Create: `tests/VCare.Api.Tests/OfficeAppHostingTests.cs`
- Modify: `Dockerfile` (a Node 22 stage that builds `@vcare/web` and copies `clients/web/dist` to `/app/wwwroot`), `.dockerignore` (`**/node_modules/`, `clients/**/dist/`; `clients/` stays in the build context)
- Modify: `README.md` (a "Front ends" section: prerequisites, `corepack pnpm install`, the dev server and its proxy, the page-URL settings for development, regenerating API types, the e2e script, and that Safari doesn't keep `Secure` cookies on `http://localhost`, so use Chrome or Firefox for local development)

**Interfaces:**
- Produces:
  - `public static class OfficeApp`.
  - `public static WebApplication UseOfficeApp(this WebApplication app)`:
    - It serves `wwwroot` through `UseDefaultFiles` and `UseStaticFiles`, placed before authentication.
    - Files under `/assets/` get `Cache-Control: public, max-age=31536000, immutable`, and `index.html` gets `no-cache`.
    - Every HTML response gets `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`.
  - `public static WebApplication MapOfficeAppFallback(this WebApplication app)` maps a fallback to `index.html` for paths that don't start with `/api/`, `/health/`, `/openapi/` or `/scalar/`, with `AllowAnonymous` and `ExcludeFromDescription()`, so it never appears in the OpenAPI contract. It's called after every other `Map…`.
  - With no `wwwroot` (local API development), both do nothing, and the API behaves as today.

- [ ] **Step 1: Write the failing tests**

The test factory points the web root at a temporary folder holding `index.html` (`<!doctype html><title>VCare</title>`) and `assets/app.js`, using `builder.UseWebRoot(...)`.

```csharp
[Fact] public async Task The_app_is_served_to_anyone_without_signing_in()
// GET / → 200 text/html, body contains "<title>VCare</title>", Cache-Control no-cache, CSP header as specified
[Fact] public async Task A_deep_link_gets_the_app()
// GET /residents/3f1c → 200 text/html (index.html)
[Fact] public async Task A_mistyped_api_path_is_404_not_the_app()
// GET /api/whatever → 404, Content-Type not text/html
[Fact] public async Task Built_assets_are_cached_for_a_year()
// GET /assets/app.js → 200, Cache-Control "public, max-age=31536000, immutable"
[Fact] public async Task The_api_still_needs_a_token()
// GET /api/me with no token → 401
```

Write each in full, as in the earlier tasks.

- [ ] **Step 2: Run them and watch them fail**

Run: `dotnet test tests/VCare.Api.Tests --filter OfficeAppHostingTests`
Expected: FAIL.

- [ ] **Step 3: Implement `OfficeApp`, wire it into `Program.cs`, and update the Dockerfile and `.dockerignore`**

- [ ] **Step 4: Run them and watch them pass, run the full `dotnet test`, then build the image**

Run: `dotnet test && docker build --tag vcare-api:local .`
Expected: PASS, and the image builds. `docker run --rm vcare-api:local ls wwwroot` lists `index.html` and `assets`.

- [ ] **Step 5: Regenerate the API contract** (it should be unchanged) **and commit**

```bash
git add src tests Dockerfile .dockerignore README.md
git commit -m "Serve the office app from the API's own address" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: CI, and an end-to-end smoke test against the real API

**Files:**
- Create: `scripts/e2e.sh`, `scripts/e2e/docker-compose.yml` (SQL Server 2022 and Mailpit)
- Create: `clients/web/playwright.config.ts`, `clients/web/e2e/mailpit.ts`, `clients/web/e2e/smoke.spec.ts`
- Modify: `.github/workflows/ci.yml` (a `clients` job and an `e2e` job)
- Modify: `README.md` (the e2e section)

**Interfaces:**
- Produces:
  - **`scripts/e2e.sh`:**
    1. `docker compose up -d --wait` (SQL Server on 1433, Mailpit with SMTP on 1025 and HTTP on 8025).
    2. `scripts/migrations.sh update`.
    3. `corepack pnpm --filter @vcare/web build`, then copy `dist` into `src/VCare.Api/wwwroot`.
    4. Start the API on `http://localhost:8080` in the background, with settings from environment variables:
       - `Hosting__BaseUrl=http://localhost:8080`
       - `Hosting__VerifyEmailPageUrl=http://localhost:8080/verify-email`
       - `Hosting__AcceptInvitePageUrl=http://localhost:8080/accept-invite`
       - `Hosting__ResetPasswordPageUrl=http://localhost:8080/reset-password`
       - SMTP pointing at Mailpit
       - `BackgroundJobs__Enabled=false`
       - test JWT values and dummy storage
    5. Wait for `/health/ready`.
    6. Run `corepack pnpm --filter @vcare/web exec playwright test`.
    7. Always stop the API and remove the containers and the copied `wwwroot`.

    It runs the same way locally and in CI.
  - **`e2e/mailpit.ts`:** `latestLinkTo(address: string, pathPrefix: string): Promise<string>` polls `GET http://localhost:8025/api/v1/search?query=to:{address}` for up to 10 seconds. It returns the first link in the newest message whose URL starts with `http://localhost:8080{pathPrefix}`.
  - **CI, `clients` job:**
    - checkout, `pnpm/action-setup` (version from `packageManager`), and `actions/setup-node` with Node 22 and a pnpm cache;
    - `pnpm install --frozen-lockfile`;
    - `pnpm -r run lint`, `pnpm -r run typecheck` and `pnpm -r run test`;
    - `pnpm --filter @vcare/api run generate && git diff --exit-code`;
    - `pnpm --filter @vcare/tokens run build && git diff --exit-code`;
    - `pnpm --filter @vcare/web run build`.
  - **CI, `e2e` job:**
    - setup-dotnet 10, Node 22 and pnpm;
    - `dotnet tool install --global dotnet-ef --version 10.0.5`;
    - `pnpm install --frozen-lockfile`;
    - `pnpm --filter @vcare/web exec playwright install --with-deps chromium`;
    - `scripts/e2e.sh`;
    - upload `clients/web/playwright-report` when it fails.

- [ ] **Step 1: Write the end-to-end tests** in `smoke.spec.ts`, Chromium only

```ts
test("a new home registers, confirms its email, signs in and finds its clock", async ({ page }) => {
  const id = Date.now().toString(36);
  await page.goto("/register");
  // step 1: name `Rowan House ${id}`, address, email `office.${id}@e2e.test`, keep Europe/London, tick the clock check
  // step 2: Ada Admin, `admin.${id}@e2e.test`, phone, address, username `admin.${id}`, password "E2e!Passw0rd"
  await expect(page.getByText(`We've sent a link to admin.${id}@e2e.test`)).toBeVisible();
  await page.goto(await latestLinkTo(`admin.${id}@e2e.test`, "/verify-email"));
  await expect(page.getByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  await page.getByRole("link", { name: "Sign in" }).click();
  // sign in as admin.${id}
  await expect(page.getByText(`Rowan House ${id}`)).toBeVisible();
  await expect(page.getByText("UK time")).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByLabel("Time zone")).toHaveValue("Europe/London");
  // sign out from the user menu → the sign-in heading
});

test("an invited carer sets a password and is sent to the carer app", async ({ page, request }) => {
  // register and verify a home as above, through the API: POST /api/carehome, then the Mailpit link
  // sign in through the API: POST /api/auth/login → accessToken
  // POST /api/staff { firstName: "Ola", …, role: "Carer", userName: `ola.${id}` } with no password
  await page.goto(await latestLinkTo(`ola.${id}@e2e.test`, "/accept-invite"));
  // set "Chosen!Passw0rd" → the sign-in notice → sign in as ola.${id}
  await expect(page.getByText(/Use the carer app on your phone or tablet/)).toBeVisible();
});

test("the signed-out pages and the shell pass an accessibility check", async ({ page }) => {
  for (const path of ["/sign-in", "/forgot-password", "/register"]) {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter(v => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  }
  // then sign in (registered and verified as above) and check "/" and "/settings" the same way
});
```

Put the register-and-verify steps in a helper in `e2e/`, so the three tests share them.

- [ ] **Step 2: Run it and watch it pass locally**

Run: `scripts/e2e.sh`
Expected: 3 passed. If it fails, fix the app or the script, not the expectations. Report every failure you hit and its cause.

- [ ] **Step 3: Add the two CI jobs, then check the workflow parses**

Run: `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest` (or `actionlint` if it's installed).
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add scripts .github clients README.md
git commit -m "Run the office app's checks and an end-to-end smoke test in CI" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the last task

1. Run `corepack pnpm -r run test`, `dotnet test` and `scripts/e2e.sh`. All must be clean.
2. Open the PR "Office app foundations (phase 2a)" against `feat/api-for-office-app`, stacked on #34. Retarget it to `main` once #34 merges.
3. Write the 2b plan from spec 6.3 and 6.4 and the regenerated contract.
