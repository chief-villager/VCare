import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { fillPasswords, renderApp, sendAgain } from "../../test/render";
import { server } from "../../test/setup";

let bodies: unknown[];

function registerAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/carehome", async ({ request }) => {
      bodies.push(await request.json());
      return answer();
    }),
  );
}

const created = () => HttpResponse.json({ careHomeId: "c1", adminStaffId: "s1" }, { status: 201 });
const refusal = (code: string, detail?: string, status = 400) =>
  HttpResponse.json({ status, code, title: "Refused", detail }, { status });

beforeEach(() => {
  bodies = [];
  registerAnswers(created);
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
  );
});

const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

async function fillHome({ confirm = true } = {}) {
  await screen.findByRole("heading", { name: "Register a care home" });
  await type("Name", "Rosewood House");
  await type("Address", "1 Rose Lane, Leeds");
  await type("Email", "office@rosewood.test");
  if (confirm) {
    await userEvent.click(
      screen.getByRole("checkbox", { name: "I've checked the time zone. Dose times will follow this clock." }),
    );
  }
}

async function fillAdmin(userName = "ada") {
  await type("First name", "Ada");
  await type("Last name", "Lovelace");
  await type("Email", "ada@rosewood.test");
  await type("Phone", "07700 900123");
  await type("Address", "2 Rose Lane, Leeds");
  await type("Username", userName);
  await fillPasswords("Chosen!Passw0rd");
}

async function toStepTwo() {
  await fillHome();
  await press("Continue");
  await screen.findByText("Step 2 of 2: The first administrator");
}

async function submitAll(userName?: string) {
  await toStepTwo();
  await fillAdmin(userName);
  await press("Register care home");
}

it("starts with the care home, on Europe/London", async () => {
  renderApp("/register");
  expect(await screen.findByText("Step 1 of 2: Your care home")).toBeVisible();
  expect(screen.getByLabelText("Time zone")).toHaveValue("Europe/London");
});

it("shows each zone with its time now", async () => {
  renderApp("/register");
  const option = await screen.findByRole("option", { name: /^Europe\/London \(\d\d:\d\d now\)$/ });
  expect(option).toBeInTheDocument();
  expect(screen.getByRole("option", { name: /^UTC \(\d\d:\d\d now\)$/ })).toBeInTheDocument();
});

it("filters the time zones as you type", async () => {
  renderApp("/register");
  await userEvent.type(await screen.findByLabelText("Search time zones"), "new_york");
  const list = screen.getByLabelText("Time zone");
  expect(within(list).getAllByRole("option").map((o) => o.getAttribute("value"))).toEqual([
    "America/New_York",
    "Europe/London",
  ]);
});

it("won't continue until the time zone is confirmed", async () => {
  renderApp("/register");
  await fillHome({ confirm: false });
  await press("Continue");
  expect(await screen.findByText("Tick the box to confirm the time zone.")).toBeVisible();
  expect(screen.queryByText("Step 2 of 2: The first administrator")).not.toBeInTheDocument();
});

it("says what is missing from the home, field by field", async () => {
  renderApp("/register");
  await screen.findByRole("heading", { name: "Register a care home" });
  await press("Continue");
  expect(await screen.findByText("Enter the care home's name.")).toBeVisible();
  expect(screen.getByText("Enter an address.")).toBeVisible();
  expect(screen.getByText("Enter your email address.")).toBeVisible();
  expect(screen.getByLabelText("Name")).toBeInvalid();
});

it("checks the email's format", async () => {
  renderApp("/register");
  await screen.findByRole("heading", { name: "Register a care home" });
  await type("Name", "Rosewood House");
  await type("Address", "1 Rose Lane");
  await type("Email", "not-an-email");
  await press("Continue");
  expect(await screen.findByText("Enter an email address, like name@example.com.")).toBeVisible();
});

it("says what is missing from the administrator, and sends nothing", async () => {
  renderApp("/register");
  await toStepTwo();
  await press("Register care home");
  expect(await screen.findByText("Enter a first name.")).toBeVisible();
  expect(screen.getByText("Enter a last name.")).toBeVisible();
  expect(screen.getByText("Enter a phone number.")).toBeVisible();
  expect(screen.getByText("Choose a username.")).toBeVisible();
  expect(bodies).toHaveLength(0);
});

it("keeps the home's details when going back", async () => {
  renderApp("/register");
  await toStepTwo();
  await press("Back");
  await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue("Rosewood House"));
  expect(screen.getByLabelText("Email")).toHaveValue("office@rosewood.test");
  expect(screen.getByRole("checkbox")).toBeChecked();
});

it("sends exactly the nested shape the API expects", async () => {
  renderApp("/register");
  await submitAll();
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]).toEqual({
    careHome: {
      name: "Rosewood House",
      address: "1 Rose Lane, Leeds",
      email: "office@rosewood.test",
      timeZoneId: "Europe/London",
    },
    admin: {
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@rosewood.test",
      phoneNumber: "07700 900123",
      address: "2 Rose Lane, Leeds",
      userName: "ada",
      password: "Chosen!Passw0rd",
    },
  });
});

it("sends the zone that was chosen", async () => {
  renderApp("/register");
  await fillHome();
  await userEvent.selectOptions(screen.getByLabelText("Time zone"), "UTC");
  await press("Continue");
  await screen.findByText("Step 2 of 2: The first administrator");
  await fillAdmin();
  await press("Register care home");
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]).toMatchObject({ careHome: { timeZoneId: "UTC" } });
});

it("tells them to check the admin's email once registered", async () => {
  renderApp("/register");
  await submitAll();
  expect(
    await screen.findByText(
      "Check your email. We've sent a link to ada@rosewood.test. Open it to confirm your address, then sign in.",
    ),
  ).toBeVisible();
});

it("puts a registered email on the administrator's email", async () => {
  registerAnswers(() => refusal("Auth.EmailRegistered", "Email already registered."));
  renderApp("/register");
  await submitAll();
  expect(await screen.findByText("An account already uses this email.")).toBeVisible();
  expect(screen.getByLabelText("Email")).toBeInvalid();
  expect(screen.getByLabelText("Email")).toHaveValue("ada@rosewood.test");
});

it("puts a taken username on the username", async () => {
  registerAnswers(() => refusal("Auth.UsernameTaken"));
  renderApp("/register");
  await submitAll();
  expect(await screen.findByText("That username is taken.")).toBeVisible();
  expect(screen.getByLabelText("Username")).toBeInvalid();
});

it("returns to step 1 for a time zone the API doesn't know", async () => {
  registerAnswers(() => refusal("CareHomes.InvalidTimeZone"));
  renderApp("/register");
  await submitAll();
  expect(await screen.findByText("Step 1 of 2: Your care home")).toBeVisible();
  expect(screen.getByText("Choose a time zone from the list.")).toBeVisible();
  expect(screen.getByLabelText("Time zone")).toBeInvalid();
});

it("shows why the API refused the password, on the password", async () => {
  registerAnswers(() => refusal("Auth.PasswordRejected", "Passwords must have at least one unique character."));
  renderApp("/register");
  await submitAll();
  expect(await screen.findByText("Passwords must have at least one unique character.")).toBeVisible();
  expect(screen.getByLabelText("New password")).toBeInvalid();
});

it("says to wait 15 minutes after too many registrations", async () => {
  registerAnswers(() => HttpResponse.json(null, { status: 429 }));
  renderApp("/register");
  await submitAll();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Too many registrations from this device. Wait 15 minutes, then try again.",
  );
});

it("can't be pressed twice while saving", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  registerAnswers(async () => {
    await gate;
    return created();
  });
  renderApp("/register");
  await submitAll();
  const button = screen.getByRole("button", { name: "Register care home" });
  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
  await sendAgain(button, screen.getByLabelText("Username"));
  release();
  await screen.findByRole("heading", { name: "Check your email" });
  expect(bodies).toHaveLength(1);
});

it("leaves focus alone when the page first opens", async () => {
  renderApp("/register");
  await screen.findByRole("heading", { name: "Register a care home" });
  expect(document.body).toHaveFocus();
});

it("moves focus to the first field of the next step, and back again", async () => {
  renderApp("/register");
  await toStepTwo();
  await waitFor(() => expect(screen.getByLabelText("First name")).toHaveFocus());
  await press("Back");
  await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
});

it("puts focus on the time zone when returning to step 1 for it", async () => {
  registerAnswers(() => refusal("CareHomes.InvalidTimeZone"));
  renderApp("/register");
  await submitAll();
  await screen.findByText("Choose a time zone from the list.");
  await waitFor(() => expect(screen.getByLabelText("Time zone")).toHaveFocus());
});
