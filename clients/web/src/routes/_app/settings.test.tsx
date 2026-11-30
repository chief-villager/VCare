import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { components } from "@vcare/api";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { renderApp } from "../../test/render";
import { server } from "../../test/setup";

type Me = components["schemas"]["MeResponse"];
type CareHome = Me["careHome"];

let home: CareHome;
let puts: unknown[];
let putAnswer: () => Response;

const ok = () => new HttpResponse(null, { status: 200 });

beforeEach(() => {
  home = {
    id: "5e2d1c0b-7a69-4f58-8e47-3d2c1b0a9f8e",
    name: "Rosewood House",
    address: "1 High Street, Bath",
    email: "office@rosewood.test",
    timeZoneId: "UTC",
  };
  puts = [];
  putAnswer = ok;
  server.use(
    http.post("*/api/auth/refresh", () => HttpResponse.json({ accessToken: "t", refreshToken: null })),
    http.get("*/api/me", () =>
      HttpResponse.json({
        staffId: "0b9c7a52-1f3e-4d8a-9c61-2a4b6d8e0f13",
        firstName: "Ada",
        lastName: "Lovelace",
        role: "Admin",
        careHome: home,
      } satisfies Me),
    ),
    http.get("*/api/carehome/me", () => HttpResponse.json(home)),
    http.put("*/api/carehome/me", async ({ request }) => {
      const body = (await request.json()) as Partial<CareHome>;
      puts.push(body);
      const answer = putAnswer();
      if (answer.ok) {
        const set = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null));
        home = { ...home, ...set };
      }
      return answer;
    }),
  );
});

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

async function openSettings() {
  const view = renderApp("/settings");
  await screen.findByRole("heading", { name: "Care home settings" });
  await screen.findByLabelText("Name");
  return view;
}

async function chooseZone(zone: string) {
  await userEvent.selectOptions(screen.getByLabelText("Time zone"), zone);
}

it("loads the home's current values", async () => {
  await openSettings();
  expect(screen.getByLabelText("Name")).toHaveValue("Rosewood House");
  expect(screen.getByLabelText("Address")).toHaveValue("1 High Street, Bath");
  expect(screen.getByLabelText("Email")).toHaveValue("office@rosewood.test");
  expect(screen.getByLabelText("Time zone")).toHaveValue("UTC");
});

it("says why the home couldn't be loaded", async () => {
  server.use(
    http.get("*/api/carehome/me", () =>
      HttpResponse.json({ status: 500, code: "Server.Oops", detail: "The home is lost." }, { status: 500 }),
    ),
  );
  renderApp("/settings");
  expect(await screen.findByRole("alert")).toHaveTextContent("The home is lost.");
});

it("sends only the name when only the name changed, and says it is saved", async () => {
  await openSettings();
  await userEvent.clear(screen.getByLabelText("Name"));
  await userEvent.type(screen.getByLabelText("Name"), "  Rosewood Lodge  ");
  await press("Save changes");
  expect(await screen.findByRole("status")).toHaveTextContent("Settings saved.");
  expect(puts).toEqual([{ name: "Rosewood Lodge", address: null, email: null }]);
  expect(screen.getByLabelText("Name")).toHaveValue("Rosewood Lodge");
});

it("sends nothing, and says nothing, when nothing changed", async () => {
  await openSettings();
  await userEvent.type(screen.getByLabelText("Name"), " ");
  await press("Save changes");
  expect(puts).toEqual([]);
  expect(screen.queryByText("Settings saved.")).not.toBeInTheDocument();
});

it("sends only what changed since the last save", async () => {
  await openSettings();
  await userEvent.type(screen.getByLabelText("Name"), "!");
  await press("Save changes");
  await screen.findByText("Settings saved.");
  await userEvent.type(screen.getByLabelText("Address"), "!");
  await press("Save changes");
  await waitFor(() => expect(puts).toHaveLength(2));
  expect(puts[1]).toEqual({ name: null, address: "1 High Street, Bath!", email: null });
});

it("asks for the new clock to be confirmed, then saves it and clears the UTC banner", async () => {
  await openSettings();
  expect(screen.getByText("Your home's clock is set to UTC.")).toBeVisible();
  await chooseZone("Europe/London");
  await press("Save changes");
  const dialog = await screen.findByRole("dialog", { name: "Change the home's clock to Europe/London?" });
  expect(dialog).toHaveAccessibleDescription(
    "From now on, which doses are due, which are missed, and when absences start will follow this clock.",
  );
  expect(puts).toEqual([]);
  await userEvent.click(within(dialog).getByRole("button", { name: "Change the clock" }));
  expect(await screen.findByText("Settings saved.")).toBeVisible();
  expect(puts).toEqual([{ name: null, address: null, email: null, timeZoneId: "Europe/London" }]);
  await waitFor(() => expect(screen.queryByText("Your home's clock is set to UTC.")).not.toBeInTheDocument());
  expect(screen.getByText("UK time")).toBeVisible();
});

it("abandons the whole save when the clock is kept", async () => {
  await openSettings();
  await userEvent.type(screen.getByLabelText("Name"), " Lodge");
  await chooseZone("Europe/London");
  await press("Save changes");
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Keep UTC" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(puts).toEqual([]);
  expect(screen.getByLabelText("Time zone")).toHaveValue("UTC");
  expect(screen.getByLabelText("Name")).toHaveValue("Rosewood House Lodge");
  expect(screen.queryByText("Settings saved.")).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toHaveFocus());
});

it("puts focus back on Save changes once a confirmed clock change is saved", async () => {
  await openSettings();
  await chooseZone("Europe/London");
  await press("Save changes");
  await userEvent.click(await screen.findByRole("button", { name: "Change the clock" }));
  await screen.findByText("Settings saved.");
  await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toHaveFocus());
});

it("puts focus on the Time zone field when the confirmed zone is refused", async () => {
  putAnswer = () =>
    HttpResponse.json({ status: 400, code: "CareHomes.InvalidTimeZone", title: "Bad zone" }, { status: 400 });
  await openSettings();
  await chooseZone("Europe/London");
  await press("Save changes");
  await userEvent.click(await screen.findByRole("button", { name: "Change the clock" }));
  await screen.findByText("Choose a time zone from the list.");
  await waitFor(() => expect(screen.getByLabelText("Time zone")).toHaveFocus());
});

it("sends every changed field with a confirmed clock change", async () => {
  await openSettings();
  await userEvent.type(screen.getByLabelText("Email"), "x");
  await chooseZone("Europe/London");
  await press("Save changes");
  await userEvent.click(await screen.findByRole("button", { name: "Change the clock" }));
  await screen.findByText("Settings saved.");
  expect(puts).toEqual([
    { name: null, address: null, email: "office@rosewood.testx", timeZoneId: "Europe/London" },
  ]);
});

it("shows a refused time zone on the Time zone field", async () => {
  putAnswer = () =>
    HttpResponse.json({ status: 400, code: "CareHomes.InvalidTimeZone", title: "Bad zone" }, { status: 400 });
  await openSettings();
  await chooseZone("Europe/London");
  await press("Save changes");
  await userEvent.click(await screen.findByRole("button", { name: "Change the clock" }));
  expect(await screen.findByText("Choose a time zone from the list.")).toBeVisible();
  expect(screen.getByLabelText("Time zone")).toBeInvalid();
  expect(screen.queryByText("Settings saved.")).not.toBeInTheDocument();
});

it("says why a save failed", async () => {
  putAnswer = () => HttpResponse.json({ status: 500, title: "Oops" }, { status: 500 });
  await openSettings();
  await userEvent.type(screen.getByLabelText("Name"), "!");
  await press("Save changes");
  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
});

it("asks for a name that has been emptied", async () => {
  await openSettings();
  await userEvent.clear(screen.getByLabelText("Name"));
  await press("Save changes");
  expect(await screen.findByText("Enter the care home's name.")).toBeVisible();
  expect(puts).toEqual([]);
});

it("still shows the frame and Settings for a home on a zone the browser doesn't know", async () => {
  // The API takes any zone .NET can resolve, such as this Windows ID, which Intl can't use.
  home.timeZoneId = "GMT Standard Time";
  vi.setSystemTime(new Date("2026-07-01T09:42:10Z"));
  await openSettings();
  const header = screen.getByRole("banner");
  expect(within(header).getByText("Rosewood House")).toBeVisible();
  expect(within(header).getByText("09:42")).toBeVisible(); // UTC, as the zone can't be shown
  expect(within(header).getByText("GMT Standard Time (not recognised)")).toBeVisible();

  // The field keeps the home's zone, rather than showing another as chosen.
  expect(screen.getByLabelText("Time zone")).toHaveValue("GMT Standard Time");
  expect(screen.getByRole("option", { selected: true })).toHaveTextContent(
    "GMT Standard Time (not recognised)",
  );
  await userEvent.type(screen.getByLabelText("Name"), "!");
  await press("Save changes");
  expect(await screen.findByText("Settings saved.")).toBeVisible();
  expect(puts).toEqual([{ name: "Rosewood House!", address: null, email: null }]);
});
