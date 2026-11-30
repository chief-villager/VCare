# VCare front ends: the office app and the carer app

**Date:** 29 November 2026
**Status:** Proposed. Written from the API on `main` at `140defd`.
**Who decided what:** The person asked Claude to make the calls itself. Each call says *Call:* and
gives its reason, so any one of them can be overturned without unpicking the rest.

---

## 1. What we are building, and why

VCare is an API with no front end. Its value, in the README's words, is "one system that every carer
records against as they work". Until carers can record against it, it records nothing.

We are building two front ends on the one API:

| | **Office app** | **Carer app** |
|---|---|---|
| Who | The registered manager, deputies, administrators (role `Admin`) | Carers and senior carers on shift (role `Carer`, and `Admin` when they work the floor) |
| Where | A desktop or laptop in the office, in daylight, with time to think | A phone or tablet on the medication trolley or in a pocket, wearing gloves, interrupted, sometimes in a dim room at night |
| What | Set the home up. Admit residents, enter prescriptions, manage staff and care plans. Read the MAR chart and the audit trail. Answer an inspector. | Do the medication round, give as-needed (PRN) medicines, check in and out of visits, look up a resident, record a weight or a hospital stay |
| Form | Web app, served from the API's own address | Native app (Expo / React Native) on home-owned shared devices |

The order matters. A home can't do a round until its residents, staff and prescriptions are in
VCare, and those are entered in the office app. So the office app comes first. The carer app is
where the clinical value is, and the API needs more work before it can support one.

### What success looks like

A pilot home runs a full week of medication rounds in VCare:

- Every dose is signed in the carer app. The only paper is the contingency sheet printed each
  morning, and nobody needs it.
- No carer signs in as someone else.
- The manager can answer "what was missed yesterday, and why?" in under a minute, from the MAR chart.

## 2. Goals, non-goals and anti-goals

**Goals**

1. An office app that covers everything the API already lets an admin do, so a home can be set up
   and run without Postman.
2. A carer app that makes the medication round faster than paper and safer than paper.
3. One typed contract between the API and both apps, checked in CI, so the API can't change shape
   without the apps knowing.
4. The API additions both apps need (section 8), built test-first like the rest of VCare.

**Non-goals for v1** (each is a decision someone has yet to make, or later work):

- No portal for family members, no rota or shift planning, no billing.
- No stock control, ordering or receipt of medicines, no barcode scanning, and no link to a
  pharmacy or GP system (GP Connect).
- No dashboard for a group of several homes.
- No signing while offline (section 5.7 says why).
- No push notifications. Who should be alerted about a missed dose is still an open decision (section 11).

**Anti-goals.** Each of these makes the product a failure even if every feature works:

- A carer records a dose against the wrong resident without seeing that resident's photo, name, date
  of birth and room.
- Signing in is slow enough that carers share one login.
- A time is shown in the device's time zone instead of the care home's.
- A status is shown by colour alone.
- "Allergy status unknown" looks the same as "No known allergies".
- The app loads resident records nobody opened, filling the audit trail with views that never
  happened.
- A device that has lost its connection shows a dose as not given when another carer has already
  given it.
- A locked phone shows a resident's name in a notification.

## 3. Users and devices

**People.** Three kinds of person use VCare. The registered manager, or an admin, sets up and
oversees. A carer or senior carer does the rounds and visits. Night staff work alone with few
colleagues, often in the dark. The API knows only two roles today, `Admin` and `Carer`. A separate
role for senior carers or nurses who give medicines is a product decision (section 11). Until it's
made, the carer app lets both roles do everything the API allows them.

**Devices.** *Call:* design for **shared devices that the home owns**: Android phones or tablets that
the home's device-management tool (MDM) enrols, kept on the trolley and passed between shifts. The
same app also works on an iPhone, an iPad, or a carer's own phone. Why:

- Care homes usually provide the devices.
- Data protection guidance, including the Data Security and Protection Toolkit, discourages personal
  devices.
- A design that works when the device is shared also works when it isn't. The reverse is not true.

This one call drives three features: fast switching between users, locking when idle, and nothing
sensitive left on a locked screen.

**Office app access.** *Call:* the office app is for `Admin` only in v1. A carer who signs in on the
web sees a page telling them to use the carer app. Nearly every route the office app needs is
admin-only in the API anyway.

## 4. Design rules

These apply to every screen. A reviewer can reject a screen for breaking one of them.

1. **Right resident, every time.** Every screen that records against a resident shows the identity
   strip: photo, full name, date of birth and age, room, and allergy status. Every confirmation
   repeats it. A resident with no photo shows "No photo — check their identity another way", and
   the office app asks for a photo when a resident is admitted.
2. **Allergies are loud.** A resident with allergies has a red banner listing each substance. A
   resident whose allergy status is `Unknown` has an amber "Allergies not recorded" banner, never a
   blank space. A resident with `NoKnownAllergies` has a quiet "No known allergies" line.
3. **Home time, always.** Every time is shown in the care home's time zone, which comes from
   `GET /api/me`. It's labelled wherever the zones could differ, for example "08:00 (UK time)" on a
   device set to another zone. Times use the 24-hour clock and dates look like `3 Feb 1940`, as on a
   paper MAR.
4. **Never colour alone.** Every status pairs its colour with a letter, an icon and a word. The MAR
   letters are the API's own: T Taken, R Refused, M Missed, W Withheld, S Asleep, H In hospital,
   L On leave, O Out of stock, V Vomited.
5. **One decision per screen** in the carer app. Touch targets are at least 48 dp, and 56 dp for
   main actions. Main actions sit in the bottom half, where a thumb reaches.
6. **Say it before saving it.** Nothing clinical is saved on one tap. Choosing an outcome opens a
   confirmation that states, in words, what will go on the record: who, what, how much, when. The
   button names the action, for example "Record Taken", never just "OK".
7. **The server decides.** Clinical writes are never shown as done before the server says so. The
   app shows "Saving…", then the server's answer. If the server refuses, the app shows its reason in
   plain words (section 5.8).
8. **Show only what the job needs.** Lists show what finds a person: name, room, age, allergy
   status, and whether they're away. The full record is opened on purpose, and that view goes in the
   resident's audit trail.
9. **No speculative loading of resident records.** No prefetching on hover, and no warming the cache
   for residents nobody opened. Each read of a resident's record is an audited view, so a prefetch
   would record a view that never happened.
10. **Accessible.** WCAG 2.2 AA. The apps still work with text at 200%, and with VoiceOver, TalkBack
    and NVDA. Both have light and dark themes, and the carer app has a dim "Night" theme for night
    rounds.
11. **Plain words.** Use "Record", "Taken", "Hold this medicine", and avoid "administer", "suspend"
    and "PRN" in carer-facing text. "As needed" means PRN. The underlying codes stay as the API
    names them.

## 5. How it's built

### 5.1 Where the code lives

*Call:* in this repository, under `clients/`, as a pnpm workspace:

```text
clients/
├── package.json            # pnpm workspace root, shared scripts
├── api/                    # @vcare/api: generated types, typed client, error messages
├── domain/                 # @vcare/domain: home-time helpers, MAR letters and states,
│                           #   NHS number check digit, outcome metadata
├── tokens/                 # @vcare/tokens: colours, type, spacing, for both apps
├── web/                    # the office app (Vite + React)
└── carer/                  # the carer app (Expo)
```

Why: a change to the API and the change it needs in an app go in one pull request, and one CI run
checks both. *Rejected:* a separate repository per app. That forces two pull requests for every
contract change and lets the two drift apart.

### 5.2 The office app

*Call:*

- React 19, TypeScript, Vite.
- TanStack Router for routes, TanStack Query for server data.
- React Hook Form with Zod for forms.
- Tailwind CSS with Radix UI primitives. The components are our own, built on Radix, in the
  shadcn/ui style.
- Lucide icons.
- i18next for strings, with English (UK) only in v1.
- Vitest, Testing Library and MSW for unit and component tests. Playwright for end-to-end tests
  against the real API.

*Rejected:*

- **Blazor**, even though the team writes C#. The carer app would still need a second stack, and
  sharing one typed client and one set of domain helpers between web and mobile is only possible in
  TypeScript.
- **Next.js.** The app needs no server rendering and no search ranking. A static build is served
  from the API's own address (5.5), so it needs no extra server.

### 5.3 The carer app

*Call:*

- Expo (React Native) with TypeScript and Expo Router.
- TanStack Query with its cache persisted on the device (5.7).
- `expo-secure-store` for tokens.
- `@vcare/tokens` as the theme.
- Lucide icons and i18next, as in the office app.
- EAS Build to make the binaries. Pilot devices get them through managed Google Play, and iOS
  through TestFlight or Apple Business Manager.
- Jest with React Native Testing Library for tests, and Maestro flows on an Android emulator for
  end to end.
- Android first, because shared devices are cheaper there and simpler to manage. iOS builds from the
  same code.

*Rejected:*

- **A web app installed on the phone (PWA).** iOS can wipe a PWA's stored data. It has no
  dependable secure storage. It's awkward to put in kiosk mode under device management. Camera
  access for barcode scanning later would also be harder.
- **.NET MAUI.** A smaller ecosystem, and nothing shared with the office app.

### 5.4 One contract

- The API already serves its OpenAPI document. The copy committed at
  `postman/specs/VCare.Api | v1/index.json` is that document. *Call:* that file becomes the contract.
  A test fails when the API's live document differs from it (plan task 1), so it can never go stale.
- `@vcare/api` generates its types from that file with `openapi-typescript`, and calls the API with
  `openapi-fetch`. CI regenerates the types and fails on any difference.
- *Call:* enums travel as names, not numbers: `"residency": "Current"`, not `0`. Today they're
  numbers, which tells a client nothing. No client exists yet, so this is the cheapest moment to
  change it (plan task 4).

### 5.5 Hosting and sign-in

*Call:* the API serves the built office app from its own address. `/` is the app and `/api` is the
API, both from the same Docker image. Why:

- The browser never makes a cross-site request, so the API needs no CORS settings.
- The refresh-token cookie can be `SameSite=Strict`.
- The app and the API it was built against always ship together.

**Office app sign-in.** *Call:*

- The access token lives in memory only, never in `localStorage`.
- The refresh token is an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/auth`. The API
  sets it only when the request carries the header `X-VCare-Client: web`.
- `refresh` and `logout` read the cookie only when that header is present. A cross-site page can't
  send a custom header without CORS, and the API allows none, so this blocks cross-site request
  forgery.
- After a page reload, the app gets a new access token by calling `refresh`.
- Only one tab refreshes at a time, using the browser's Web Locks API; the other tabs wait and
  share the result. Refresh rotates the token, so two tabs presenting the same cookie at the same
  moment look like token reuse, and the server ends the whole session. This was found while
  building phase 1.
- The app signs out after 30 minutes idle, because office PCs are shared too.
- The API already ends a session after 12 hours at most.

This is plan task 6.

**Carer app sign-in.**

- **v1** signs in with username and password, keeps the refresh token in secure storage, and locks
  after 2 minutes idle. Unlocking needs the password again.
- **Switch user** signs the current person out, which revokes their refresh token, and opens the
  sign-in screen.
- **Before the pilot**, admins enrol each device from the office app, and staff sign in on enrolled
  devices with their name and a 6-digit PIN (section 8, phase 5). A full password 30 times a shift
  is what leads to shared logins, so this has to land before the pilot.

### 5.6 Keeping data fresh

*Call:* polling, not websockets, in v1. The round, visit and Today screens refetch every 30 seconds
and whenever the app returns to the foreground. Every write refetches what it changed. Twenty devices
polling every 30 seconds is negligible load. SignalR can come later if staleness becomes a real
complaint.

### 5.7 Offline

*Call:* reads keep working offline, but writes don't.

- The carer app keeps its last copy of the round, today's visits, and each opened resident's
  identity strip and allergies.
- Offline, it shows them under a banner: "No connection — last updated 08:42. You can't record
  until the connection is back."
- **Why no signing offline:** the server is the only place that knows whether a dose has already
  been given. Two offline devices could each record the same dose as given, and the resident would
  get it twice. That risk is worse than stopping the round.
- **What happens when the network or power fails:** the office app prints each resident's
  contingency sheet for the day: the doses due, with boxes to initial. Senior staff print it each
  morning. Doses given on paper are entered afterwards as late entries. The API accepts them for 12
  hours after the dose was due.
- Before the pilot, the home's Wi-Fi is walked round with a phone, so we know where the dead spots
  are.

### 5.8 Errors

The API returns problem details with a `code`, such as `Medications.ResidentLeftHome` or
`CarePlans.EditConflict`. `@vcare/api` maps each known code to a plain message and a next step. An
unknown code falls back to the API's own `detail`. Examples:

| Code | What the carer or admin sees |
|---|---|
| `Medications.ResidentLeftHome` | "Audrey has left the home (discharged on 19 Nov at 07:30). No doses can be recorded after that." |
| `Medications.WitnessRequired` | "This is a controlled drug. A second member of staff needs to witness it." |
| `CarePlans.EditConflict` | "Someone else saved this care plan while you were editing. Here are their changes." It then opens the conflict view. |
| `Medications.AllergyConflict` | "This medicine matches Audrey's recorded allergy: Penicillin. Only continue if the prescriber has confirmed it." It then asks for the override reason. |
| `Patients.NhsNumberInUse` | "Another resident already has this NHS number." |

### 5.9 Time: what the API sends today

The API sends two kinds of time, and neither carries a time-zone marker:

- **Care home wall-clock times**, with no zone: everything in Medications and Patients. That covers
  due times, given times, held and stopped times, absences, weights and leaving dates. They're
  stamped by `ICareHomeClock`.
- **UTC instants**: visit check-in and check-out, audit entries, and care plan version times. They're
  stamped by `GetUtcNow()`. They're stored correctly, but they come back from the database without a
  zone, so they leave the API looking like wall-clock times.

*Call:* the API marks UTC instants with `Z` (plan task 5). `@vcare/domain` then has two helpers, and
every screen uses them:

- `homeTime(value)` shows a wall-clock time exactly as sent.
- `instant(value, zone)` converts a `Z` time into the home's zone.

Neither ever uses the device's zone.

### 5.10 Development data

*Call:* a seed script in `clients/tools/seed` creates "Rosewood House" through the API itself, so
every rule the API enforces is respected. It includes:

- 12 residents, one with allergies, one with an unknown allergy status, and one in hospital;
- orders with regular, weekly, one-off, phased and as-needed schedules, and one controlled drug;
- three carers and an admin;
- a week of history.

Both local development and the Playwright tests use it.

## 6. The office app, screen by screen

### 6.1 Frame

```text
┌ VCare · Rosewood House ───────────────────────── 10:42 UK time · Ada Admin ▾ ┐
│ Today         │                                                              │
│ Residents     │   (page)                                                     │
│ Visits        │                                                              │
│ Staff         │                                                              │
│ Settings      │                                                              │
└───────────────┴──────────────────────────────────────────────────────────────┘
```

On narrow screens the sidebar collapses into a menu. The home's clock is always visible, so the
office and the floor read the same time.

### 6.2 Signing in and setting up

- **Sign in**, **Forgot password**, **Reset password** and **Verify email** are pages under `/`. The
  emailed links point at these pages, not at the API (plan task 7). *Call:* the verification link
  moves from the API to the app, because today it opens a raw API reply in the browser.
- **Accept invitation** (`/accept-invite?email=…&token=…`) lets a new member of staff set their own
  password. *Call:* admins invite staff and no longer choose their password (plan task 7).
- **Register a care home** is a short wizard:
  1. The home: name, address, email, and time zone. The time zone defaults to `Europe/London` and has
     to be confirmed: "Dose times will follow this clock."
  2. The first admin.
  3. Done, with a checklist: invite your staff, admit your residents, enter each resident's current
     medicines, then check them against the paper MAR with a second person.
- **Settings** edits the home's details and time zone. A home still on `UTC` from the migration gets
  a banner on every page: "Your home's clock is set to UTC. Set it to your local time zone."

### 6.3 Residents

```text
Residents                                     [ Search name or room ]  [ Admit resident ]
Living here (22) · Discharged (4) · Died (3)
┌──────┬────────────────┬──────┬─────────────┬─────────────────────────┬──────────────┐
│      │ Name           │ Room │ Born        │ Allergies               │              │
├──────┼────────────────┼──────┼─────────────┼─────────────────────────┼──────────────┤
│ [ph] │ Audrey Test    │ 1    │ 3 Feb 1940  │ ■ Has allergies         │              │
│ [ph] │ Bola Test      │ 2    │ 9 Jun 1938  │ ▲ Not recorded          │              │
│ [ph] │ Edna Test      │ 3    │ 1 Jan 1935  │ No known allergies      │ In hospital  │
└──────┴────────────────┴──────┴─────────────┴─────────────────────────┴──────────────┘
```

Search filters on the device, since a home has 20 to 120 residents. Each row is built only from
`PatientListItem`, so loading the list records no views. Plan task 8 adds `hasPhoto` and `away` to
the list item.

### 6.4 A resident's record

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ [PHOTO]  Audrey Test · 3 Feb 1940 (86) · Room 1 · Living here    [ Actions ▾ ]│
│ ███ ALLERGIES: Penicillin — severe, rash ███                                  │
│ Overview | Medicines | MAR chart | Care plan | Visits | Documents | Activity   │
└───────────────────────────────────────────────────────────────────────────────┘
```

- **Overview:**
  - Personal details and emergency contact.
  - Care details: the NHS number, shown as `943 476 5919` and checked against its check digit as it's
    typed (the API checks it too); the GP's name, practice and phone; the room; the admission date.
  - Weights, as a list with a small inline line chart and the change over the last 30 days.
  - Attorneys, kept apart from next of kin, each with their kind: health and welfare, or property
    and financial affairs.
- **Allergies** sit in the header banner and in an Overview section. Admins can add one (substance,
  reaction, severity), record "No known allergies" when none are listed, or remove one, which asks
  them to confirm.
- **Medicines:** active, held and stopped orders. Each opens a drawer with its schedule, instructions,
  prescriber, who entered it, and its status history. The drawer's actions are **Hold**, **Restart**
  and **Stop**, and each one needs a reason. **Add medicine** opens the order wizard (6.5).
- **MAR chart:** see 6.6.
- **Care plan:**
  - The current goal and each diagnosis with its goal and intervention. **Edit** sends the version it
    started from.
  - On a `409`, the conflict view shows the newer version side by side with your edit, so you can
    redo yours on top of it.
  - **Versions** lists every version (number, who edited it, when) and opens any of them.
  - The plan prints on A4.
- **Visits:** upcoming and past visits for this resident. **Schedule visits** takes days and a time.
  Admins can assign staff and cancel a visit with a reason. Each visit shows every carer's check-in,
  check-out, tasks and notes.
- **Documents:** a list of the resident's documents (plan task 8 adds it), plus upload, limited to
  the API's allowed types, and download. Uploading a profile photo is here as well.
- **Activity:** the audit trail for admins, newest first, with **Load older**. Each entry shows who,
  what (viewed, created, updated), and each changed value before and after.
- **Actions ▾:**
  - Start or end a hospital stay or leave.
  - Discharge, record a death, or readmit. Each opens a confirmation that states the consequence,
    for example "From 14:05 today no dose will be expected or can be recorded for Audrey."

### 6.5 Adding a medicine

A wizard with one step per screen and a summary down the side:

1. **Medicine:** the name, the route (a list of the API's routes), instructions, and whether it's a
   controlled drug.
2. **When:** choose one of:
   - At set times every day
   - On certain days of the week
   - Every few days
   - Once
   - As needed

   Then the dose, the times as chips, and the start and end dates. **Add a dose change** creates a
   phased schedule, for example 1 tablet, then 2 from the 14th. An as-needed medicine asks instead
   what it's for, the minimum gap between doses, the most doses in 24 hours, and the maximum dose
   text.
3. **Prescriber.**
4. **Check:** the first 7 days of doses as the API will expect them, in a small grid, plus a check
   against the resident's allergies. If the API answers `Medications.AllergyConflict`, this step
   shows the clash and asks for the prescriber's confirmation as the override reason.
5. **Save.**

Whether a second person must check a transcribed order is still an open decision (section 11). Until
it's made, the review step and the MAR's "entered by" line are the only safeguard, and the design
leaves room for a "Checked by" step after step 4.

### 6.6 The MAR chart

This is the record an inspector asks for, so it's built to print first.

```text
Audrey Test · born 3 Feb 1940 · Room 1 · NHS 943 476 5919      ALLERGIES: Penicillin
November 2026                                            [ ‹ October ]  [ December › ]  [ Print ]
                                1   2   3   4   5   6   7  …  28  29  30
Paracetamol 500 mg tablets
 2 tablets · by mouth   08:00   T   T   R   T   T   H   H  …   T   ·   ·
                        20:00   T   T   T   S   T   H   H  …   T   ·   ·
Morphine sulfate 10mg/5ml  CD
 2.5 ml · by mouth      08:00   Tʷ  Tʷ  Tʷ  Tʷ' Tʷ  H   H  …
 ── held 14 Nov 10:20 by Ada Admin: "GP review" ── restarted 16 Nov 09:00 ──
As needed — Lactulose 3.35g/5ml, for constipation
 12 Nov 20:10   10 ml   T   BO   "Constipated 3 days"
Key  T Taken · R Refused · M Missed · W Withheld · S Asleep · H In hospital · L On leave
     O Out of stock · V Vomited · ' late entry · ʷ witnessed · ▒ before the order was entered
Staff  AA Ada Admin · BO Bola Okafor · KS Kemi Smith
```

- **Cell states** come straight from `MarCellState`:
  - `NotDue`: blank
  - `Due`: amber, with "due"
  - `Missed`: red, with M
  - `Signed`: the outcome letter
  - `Away`: blue, with H or L
  - `NotRecorded`: grey hatching
- **Clicking a cell** shows who signed it, when, the dose, notes, the late reason, and the witness.
  Staff ids become names through `GET /api/staff` (plan task 2).
- **Print:** A4 landscape, one resident per page, with the header, the key and the staff list on
  every page. The staff list is the signature list a paper MAR carries.

### 6.7 Staff

- **The list** shows name, role, and active or deactivated.
- **Invite** takes name, email, phone and role, and sends the invitation email.
- **A profile** has contact details, a role change (warning: "They'll be signed out everywhere"),
  deactivation with a reason and reactivation, and documents such as a DBS certificate, training
  records and right to work.

### 6.8 Today and the visits board (they arrive with the round API, phase 3)

- **Today:**
  - How the current round is going across the home: due, done, overdue.
  - Missed doses that can still be recorded, with "can be recorded until 21:00".
  - Residents who are away.
  - Today's visits: not started, in progress, done, cancelled.
- **Visits board:** one day across the home, by time, with each visit's resident, staff and status.
  You can assign staff from here.

Until phase 3, the office app opens on Residents.

### 6.9 Printing

The office app uses its own print stylesheets for the MAR chart, the care plan, and each resident's
daily contingency sheet (5.7). In the browser that's "Print" in the app's own menu.

## 7. The carer app, screen by screen

### 7.1 Frame

There are three tabs: **Round**, **Visits** and **Residents**. The header shows the home's time,
whether the device is connected, and the signed-in person's initials. Tapping the initials gives
**Lock** and **Switch user**.

### 7.2 The round

```text
┌──────────────────────────────────────┐
│ 08:00 round              08:12  ● on │
│ 14 of 22 residents done   [ Filter ] │
├──────────────────────────────────────┤
│ [ph] Audrey Test            Room 1   │
│      3 due · 1 controlled drug     › │
│ [ph] Bola Test   ▲ Allergies? Room 2 │
│      2 due                         › │
│ [ph] Edna Test              Room 3   │
│      In hospital · nothing to give   │
│ ✓    Funmi Test             Room 4   │
│      All recorded by 08:05           │
├──────────────────────────────────────┤
│   Round       Visits      Residents  │
└──────────────────────────────────────┘
```

- **Which round:** the app picks the round that's open now, meaning every dose inside its window
  (from an hour before it's due to an hour after). Missed doses that can still be recorded are
  listed above the round.
- **Order:** residents are sorted by room, which is the trolley's route. The order can be changed
  for a home whose rooms aren't in walking order.
- **Data:** one request for the whole home, `GET /api/medication/round` (phase 3). It returns only
  list-level details about each resident.

### 7.3 Giving a resident's medicines

```text
┌──────────────────────────────────────┐
│ ‹ Round                              │
│ [  PHOTO  ]  Audrey Test             │
│              3 Feb 1940 · 86 · Rm 1  │
│ ██ ALLERGIES: Penicillin (severe) ██ │
├──────────────────────────────────────┤
│ Due 08:00 · until 09:00              │
│ Paracetamol 500 mg tablets           │
│ 2 tablets · by mouth                 │
│ "With food"                          │
│ [ Taken  T ]  [ Refused  R ] [ More ]│
├──────────────────────────────────────┤
│ Due 08:00 · until 09:00     ◆ CD     │
│ Morphine sulfate 10mg/5ml            │
│ 2.5 ml · by mouth · needs a witness  │
│ [ Taken  T ]  [ Refused  R ] [ More ]│
├──────────────────────────────────────┤
│ As needed                            │
│ Lactulose · for constipation         │
│ Last: yesterday 20:10 · 1 of 2 today │
│ [ Give ]                             │
└──────────────────────────────────────┘
```

- Opening the resident reads their allergies, which is a deliberate, audited view. They're about to
  be given medicines, so the view is real.
- **More** offers Withheld (asks for the clinical reason), Asleep, Out of stock and Vomited.
- **The confirmation:**

```text
┌──────────────────────────────────────┐
│ Record this dose?                    │
│ [ph] Audrey Test · Room 1            │
│ Paracetamol 500 mg tablets           │
│ 2 tablets by mouth · due 08:00       │
│ Taken · at 08:12                     │
│ Notes (optional) [                 ] │
│ [ Back ]            [ Record Taken ] │
└──────────────────────────────────────┘
```

- **Late entries:** once the window has closed, the sheet asks why it's late, for example "Recorded
  after the round. Given at 08:20 from the paper sheet". It also asks when the dose was actually
  given. The API accepts this until 12 hours after the dose was due.
- **Controlled drugs:** after the confirmation, a witness step hands the device to the second person:
  "Hand the device to your witness." The witness signs in on this device with their own details. The
  API gives back a short-lived witness token, and the record carries the witness's identity, not a
  name the first carer picked (phase 3). The API refuses the person giving the dose as their own
  witness.
- After saving, the resident's doses refetch. When every dose for the round is recorded, the app
  returns to the round with "Audrey — all recorded".

### 7.4 As-needed medicines

The card shows:

- what the medicine is for;
- the last dose, with its time, amount and who gave it;
- how many have been given in the last 24 hours, against the most allowed;
- the earliest time the next dose is allowed.

**Give** is disabled until then, with the reason, for example "Next dose from 12:10: at least 4 hours
between doses". The form asks for the dose given, the reason (filled in from what it's for), and
notes. A controlled drug goes through the witness step. The API already enforces the gap and the
24-hour limit. The app shows them so nobody tries. *Not in v1:* a reminder to check later whether the
medicine worked, which needs an API field nobody has designed yet.

### 7.5 Visits

- **My visits today** shows time, resident and status, from `GET /api/visit?day=…&mine=true`
  (phase 3).
- **A visit** shows the identity strip, then **Check in**. The server records the time and the screen
  shows it.
- The visit then shows three tasks: **Medication**, **Personal care** and **Feeding**. Each is done or
  not done, with a note.
- **Check out** asks for a note on any task not done.
- Check-in and check-out need a connection, because the server records the time.
- The API lets only the `Carer` role check in and out. An admin sees visits read-only, and whether
  that should change is an open decision.

### 7.6 Residents

- **The list:** search by name or room, built from `PatientListItem` only.
- **A resident**, which is an audited view:
  - the identity strip and allergies;
  - the current care plan, read-only;
  - the last 7 days of the MAR, read-only (phase 3 opens the MAR to carers);
  - weights, with **Record weight**;
  - absences, with **Gone to hospital**, **Going on leave** and **Back**.
- Recording a death or a discharge stays in the office app.

### 7.7 States every screen handles

- Loading, which shows skeletons and never fake data.
- Offline (5.7).
- Saving.
- Refused, with the plain message (5.8).
- Session ended, which goes to sign-in and keeps any unsent note text in memory only, never on disk.
- Resident left the home.
- Empty, for example "No doses due in this round".

## 8. What the API needs

The API supports almost every admin task already. These are the gaps the apps hit, grouped by the
phase that delivers them.

### Phase 1: for the office app

This is detailed in `docs/superpowers/plans/2026-11-30-api-for-the-office-app.md`. Row *n* is that
plan's task *n*.

| # | Need | Change |
|---|---|---|
| 1 | A contract that can't go stale | A test fails when the committed OpenAPI file differs from the API's live document |
| 2 | Staff names everywhere (MAR, care plan versions, audit, witness), and the staff list page | `GET /api/staff` → `StaffListItem(Id, FirstName, LastName, Role, IsActive)`, for admins and carers |
| 3 | Who is signed in, their role, and their home's time zone | `GET /api/me` → `MeResponse(StaffId, FirstName, LastName, Role, CareHome)`. `GET /api/carehome/me` → `CareHomeResponse(Id, Name, Address, Email, TimeZoneId)` |
| 4 | Enums a client can read | Enums are sent as names. A schedule's weekdays come back as the string the request takes (`"Mon, Thu"`) |
| 5 | Times a client can trust | UTC instants carry `Z`. The audit `before` parameter is read as an instant |
| 6 | Safe sign-in for the web | Refresh token in an `HttpOnly` cookie when `X-VCare-Client: web` is sent |
| 7 | Staff set their own password; email links open the app | Staff are invited without a password and accept at `Hosting:AcceptInvitePageUrl`. Verification links go to `Hosting:VerifyEmailPageUrl` |
| 8 | Photos, away status and document lists | `hasPhoto` and `away` on the resident list item. `GET /api/patient/{id}/profile-image` and `GET /api/staff/{id}/profile-image` stream the photo. `GET /api/patient/{id}/documents` and `GET /api/staff/{id}/documents` list `DocumentListItem(Key, FileName)` |
| 9 | Typed responses for the generated client | Every route declares what it returns, so the OpenAPI document has a schema for every response body. This was added during the build, when no route declared one |

### Phase 3: for the round and the carer app (its own build plan, written when phase 2 starts)

| Need | Change |
|---|---|
| The whole home's round in one request | `GET /api/medication/round?day=` returns each current resident's list-level identity (id, name, room, `hasPhoto`, allergy status, away). It also returns each dose with its order, schedule, due time, dose, medicine, route, instructions, controlled-drug flag, `MarCellState`, the time it can be recorded until, and the recorded outcome if there is one. `&patientId=` narrows it to one resident |
| As-needed medicines on the floor | The same response gives each active PRN order: indication, last given (time, dose, by), doses in the last 24 hours, the most allowed, and the next allowed time |
| Outcome choices from the server | `GET /api/medication/outcome-codes` → name, letter, needs a reason, needs a controlled-drug witness, counts as given |
| Carers can read the MAR | The month MAR chart opened to `Admin_Or_Carer`. Reads stay audited |
| Visits by day | `GET /api/visit?day=&mine=` across the home, with each resident's name and room |
| A witness who really witnessed | `POST /api/auth/witness` (username and password) → a single-use witness token that lasts 5 minutes. Administrations take `WitnessToken` instead of `WitnessStaffId` |
| Resend a lost or expired invitation | `POST /api/staff/{id}/invite` sends a fresh invitation to someone who hasn't accepted. Invitations expire after a day (Identity's default). This was found while building phase 1 |

### Phase 5: before the pilot

| Need | Change |
|---|---|
| Fast, personal sign-in on shared devices | Device enrolment: an admin creates an enrolment code, shown as a QR code in the office app. PIN sign-in works only on an enrolled device, and five wrong PINs lock the PIN until the password is used |
| Alerts for missed doses | Waiting on the decision of who should be told (section 11) |

## 9. How it looks

- **Type:** *Call:* **Atkinson Hyperlegible Next** for text and **Atkinson Hyperlegible Mono** for
  doses, times and NHS numbers. Both were designed for readers with low vision. They tell `1`, `l`
  and `I` apart, and `0` from `O`, which matters when a dose reads "1 tablet". Both are bundled with
  each app, with no request to Google at run time, so a clinical system makes no third-party calls.
- **Scale:** the office app uses 14 / 16 / 20 / 24 / 32 px. The carer app uses 17 / 20 / 24 / 28 pt,
  where 17 is the platform's body size.
- **Colour:** *Call:* a calm base of slate, with a slight blue bias, and one teal accent for actions.
  Red, amber, green and blue are kept for clinical meaning and never used for decoration.

| Token | Light | Dark | Means |
|---|---|---|---|
| `bg` | `#F7F9FA` | `#0E161C` | Page |
| `surface` | `#FFFFFF` | `#15212A` | Cards, sheets |
| `text` | `#14212B` | `#E6EDF2` | Body text |
| `text-muted` | `#4A5A66` | `#A3B1BC` | Secondary text |
| `border` | `#D5DDE3` | `#2A3A46` | Dividers |
| `accent` | `#0B6E69` | `#4FC1B9` | Buttons, links, focus |
| `given` | `#1F7A3A` on `#E6F4EA` | `#7DD69A` on `#12301C` | Taken, all recorded |
| `due` | `#7A4F00` on `#FFF4D6` | `#F5C566` on `#3A2C08` | Due now, allergies not recorded |
| `missed` | `#B3261E` on `#FCE8E6` | `#FF8A80` on `#3D1512` | Missed, allergy banner, refused writes |
| `away` | `#1D5FA8` on `#E3EEFA` | `#8DB8F2` on `#10263F` | In hospital, on leave |
| `inactive` | `#5F6B73` on `#EEF1F3` | `#9AA7B0` on `#1C2830` | Not recorded, stopped |

The "Night" theme in the carer app is the dark palette with brightness lowered further. The tokens
task checks every text and background pair with a contrast checker: at least 4.5:1 for text and 3:1
for borders and icons. A pair that fails is changed in the token file, not overridden on a screen.

- **Shared components**, built once per app from the same tokens:
  - `IdentityStrip`, `AllergyBanner`, `StatusChip`, `MarCell` and `MarGrid`;
  - `DoseCard`, `OutcomeButtons`, `ConfirmSheet` and `WitnessStep`;
  - `HomeTime` and `Instant`;
  - `OfflineBanner`, `ProblemMessage` and `EmptyState`.
- **Motion:** almost none. Nothing animates between a tap and a confirmation.

## 10. Phases

The sizes are rough, for one developer, and are there to set the order, not a deadline.

Phase 2 is built as four plans, each of them working software on its own:

- **2a Foundations:** the workspace and shared packages, sign-in and the pages emailed links open, registering a home, settings, the API serving the app, and CI with an end-to-end test.
- **2b Residents.**
- **2c Medicines** and the MAR chart.
- **2d Staff, care plans and visits.**

Each plan is written when the one before it is done.

| Phase | What | Rough size | Done when |
|---|---|---|---|
| 1 | **API for the office app** (8, phase 1) | 1–2 weeks | All nine changes merged, with tests. CI is green, including the contract test |
| 2 | **Office app v1** | 4–6 weeks | An admin can register a home, invite staff, admit residents with photos, record allergies, enter every kind of order, keep a care plan, schedule visits, read and print the MAR, and read the audit trail, all without Postman. The Playwright suite covers each of these against the real API |
| 3 | **API for the round** (8, phase 3). Can run alongside phase 2 | ~2 weeks | The round, outcome-code, visits-by-day and witness changes are merged, with tests. The office app gains Today and the visits board |
| 4 | **Carer app v1** | 4–6 weeks | A carer can do a full round on an Android device against the seed home, including PRN, a controlled drug with a witness, a late entry and an away resident. They can check in and out of a visit, record a weight and an absence. The Maestro flows cover each one |
| 5 | **Ready for a pilot** | 3–4 weeks | Device PIN sign-in. The contingency sheet print. An accessibility audit against WCAG 2.2 AA. An external penetration test. The clinical safety work (below). A data protection impact assessment. The home's Wi-Fi checked. Training material |
| 6 | **Pilot** in one home | 2–4 weeks | The success measures in section 1 |

**Clinical safety and assurance.** A system that records medicines given is health IT under the NHS
clinical risk standards:

- **DCB0129** is for the manufacturer, which here means VCare.
- **DCB0160** is for the care home deploying it.

Before the pilot, VCare needs a named Clinical Safety Officer, a hazard log that starts from section
2's anti-goals, and a safety case report. Homes will also ask for the evidence the NHS's Digital
Technology Assessment Criteria (DTAC) list, and they have their own Data Security and Protection
Toolkit to complete. This is phase 5 work, but the hazard log should start in phase 2, while the
design can still change.

**Going live in a home.** The home's time zone must be set; the migration set every home to UTC.
Every current order must be entered and then checked against the paper MAR by two people. Every
member of staff must be invited and have signed in once. The contingency sheets must be printed for
day one.

## 11. Decisions still open

These are for the home, a clinician or the product owner. The design leaves a place for each.

From the review:

- Structured doses.
- A second person checking a transcribed order.
- A controlled-drugs register.
- Alerts for missed doses and missed visits.
- Daily care records.
- The fuller care plan.
- Infrastructure as code and a secrets manager.

New ones this design raises:

- A role between carer and admin, such as senior carer or nurse, for who may give medicines.
- Whether admins may check in and out of visits.
- The idle lock time. The design uses 2 minutes on the carer app and 30 on the office app.
- Whether carers should see the whole month's MAR. *Call* for v1: yes, read-only and audited.
- Each home's agreement that the MAR letters match its paper chart, as the code's own comment asks.

## 12. Risks

| Risk | What reduces it |
|---|---|
| Wi-Fi dead spots stop the round | Reads cached on the device, the contingency sheet, a Wi-Fi walk before the pilot |
| The wrong resident | Identity strip on every recording screen and every confirmation, and a warning for a resident with no photo |
| Orders entered wrongly | The wizard's check step with a 7-day preview, and "entered by" on the MAR. A second-person check is an open decision |
| Shared logins | PIN sign-in on enrolled devices before the pilot, and switching user in one tap |
| The home's clock is wrong | Time zone confirmed at registration, and a UTC banner on every page |
| The audit trail fills with views nobody made | Design rule 9, and a test in each app that loading a list makes no record read |
| The API's shape drifts from the apps | The contract test (plan task 1) and type generation in CI |
| Carers on personal phones | A shared-device design, nothing sensitive on a locked screen, and secure storage |

## 13. Left to whoever builds it

- Exact wording, within design rule 11 and the messages in 5.8.
- Layout details inside each screen that don't break a design rule.
- The idle-lock warning (the design suggests a 10-second countdown).
- The order of tabs inside a resident's record.
- Which small libraries to add for dates (`@internationalized/date` or `date-fns-tz`) and for the
  QR code in phase 5.
