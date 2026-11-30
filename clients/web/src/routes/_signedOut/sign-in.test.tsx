import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { components } from "@vcare/api";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { renderApp, sendAgain, signInAs } from "../../test/render";
import { server } from "../../test/setup";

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

let loginBodies: unknown[];
let resendBodies: unknown[];

const refusal = (status: number, code: string | null) =>
  HttpResponse.json({ status, code, title: "Refused" }, { status });

function loginAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/auth/login", async ({ request }) => {
      loginBodies.push(await request.json());
      return answer();
    }),
  );
}

beforeEach(() => {
  loginBodies = [];
  resendBodies = [];
  loginAnswers(() => HttpResponse.json({ accessToken: "t", refreshToken: null }));
  server.use(
    // Nobody is signed in when the page opens.
    http.post("*/api/auth/refresh", () => refusal(401, "Auth.NoRefreshToken")),
    http.get("*/api/me", ({ request }) =>
      request.headers.get("authorization") === "Bearer t"
        ? HttpResponse.json(ada)
        : refusal(401, "Auth.InvalidToken"),
    ),
    http.post("*/api/auth/verify-email/resend", async ({ request }) => {
      resendBodies.push(await request.json());
      return new HttpResponse(null, { status: 202 });
    }),
  );
});

it("signs in with a username and password, and goes to the home page", async () => {
  const { router } = renderApp("/sign-in");
  await signInAs("ada", "Passw0rd!");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(loginBodies).toEqual([{ userName: "ada", password: "Passw0rd!" }]);
  expect(router.state.location.pathname).toBe("/");
});

it("goes on to where the person was going once they've signed in", async () => {
  const { router } = renderApp("/sign-in?redirect=%2Fsettings");
  await signInAs("ada", "Passw0rd!");
  expect(router.state.location.pathname).toBe("/settings");
  expect(await screen.findByRole("heading", { name: "Care home settings" })).toBeVisible();
});

it("only follows a redirect inside the app", async () => {
  const { router } = renderApp("/sign-in?redirect=https%3A%2F%2Fevil.example%2F");
  await signInAs("ada", "Passw0rd!");
  expect(router.state.location.pathname).toBe("/");
});

it.each([
  "//evil.example",
  "https://evil.example/settings",
  "//evil.example/settings",
  "/\\evil.example/settings",
  // Each starts with a single "/", but the browser's URL parser tidies it into "//evil.example".
  "/.//evil.example",
  "/a/..//evil.example",
  "/./\\evil.example",
  "settings",
])("goes to the home page rather than follow a redirect to %s", async (redirect) => {
  const { router } = renderApp(`/sign-in?redirect=${encodeURIComponent(redirect)}`);
  await signInAs("ada", "Passw0rd!");
  expect(router.state.location.href).toBe("/");
  expect(await screen.findByText("Rosewood House")).toBeVisible();
});

it.each([
  [401, "Auth.InvalidCredentials", "That username and password don't match."],
  [401, "Auth.LockedOut", "Too many wrong passwords. Try again in 15 minutes."],
  [403, "Auth.Deactivated", "This account has been closed. Ask your manager if you think that's wrong."],
  [429, null, "Too many attempts from this device. Wait a minute, then try again."],
])("says why it can't sign in when the API answers %i %s", async (status, code, message) => {
  loginAnswers(() => (code === null ? new HttpResponse(null, { status }) : refusal(status, code)));
  const { router } = renderApp("/sign-in");
  await signInAs("ada", "wrong");
  expect(screen.getByRole("alert")).toHaveTextContent(message);
  expect(router.state.location.pathname).toBe("/sign-in");
});

it("offers to send the confirmation link again to someone who hasn't confirmed their email", async () => {
  loginAnswers(() => refusal(403, "Auth.EmailNotConfirmed"));
  renderApp("/sign-in");
  await signInAs("ada", "Passw0rd!");
  expect(screen.getByRole("alert")).toHaveTextContent("Confirm your email address first.");

  await userEvent.type(screen.getByLabelText("Email"), "ada@rosewood.test");
  await userEvent.click(screen.getByRole("button", { name: "Send the link again" }));
  expect(await screen.findByText("If that address needs confirming, we've sent a new link.")).toBeVisible();
  expect(resendBodies).toEqual([{ email: "ada@rosewood.test" }]);
});

it("says to wait 15 minutes when too many links have been asked for", async () => {
  loginAnswers(() => refusal(403, "Auth.EmailNotConfirmed"));
  server.use(http.post("*/api/auth/verify-email/resend", () => new HttpResponse(null, { status: 429 })));
  renderApp("/sign-in");
  await signInAs("ada", "Passw0rd!");

  await userEvent.type(screen.getByLabelText("Email"), "ada@rosewood.test");
  await userEvent.click(screen.getByRole("button", { name: "Send the link again" }));
  expect(
    await screen.findByText("Too many links asked for from this device. Wait 15 minutes, then try again."),
  ).toBeVisible();
  expect(
    screen.queryByText("If that address needs confirming, we've sent a new link."),
  ).not.toBeInTheDocument();
});

it("asks for the username and password before sending anything", async () => {
  renderApp("/sign-in");
  await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
  expect(await screen.findByLabelText("Username")).toHaveAccessibleDescription("Enter your username.");
  expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Enter your password.");
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  expect(loginBodies).toEqual([]);
});

it("can't be sent twice while it's signing in", async () => {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  loginAnswers(async () => {
    await answered;
    return HttpResponse.json({ accessToken: "t", refreshToken: null });
  });
  renderApp("/sign-in");
  await userEvent.type(await screen.findByLabelText("Username"), "ada");
  await userEvent.type(screen.getByLabelText("Password"), "Passw0rd!");
  const button = screen.getByRole("button", { name: "Sign in" });
  await userEvent.click(button);

  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
  await sendAgain(button, screen.getByLabelText("Password"));
  answer();
  expect(await screen.findByText("Rosewood House")).toBeVisible();
  expect(loginBodies).toHaveLength(1);
});

it("keeps focus on Sign in after a failed sign-in", async () => {
  loginAnswers(() => refusal(401, "Auth.InvalidCredentials"));
  renderApp("/sign-in");
  await signInAs("ada", "wrong");
  expect(screen.getByRole("alert")).toHaveTextContent("That username and password don't match.");
  expect(screen.getByRole("button", { name: "Sign in" })).toHaveFocus();
});

it("links to resetting a password and to registering a care home", async () => {
  renderApp("/sign-in");
  expect(await screen.findByRole("link", { name: "Forgotten your password?" })).toHaveAttribute(
    "href",
    "/forgot-password",
  );
  expect(screen.getByRole("link", { name: "Register a care home" })).toHaveAttribute("href", "/register");
});
