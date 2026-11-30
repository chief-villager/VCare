import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { fillPasswords, renderApp, sendAgain, signedIn } from "../../test/render";
import { server } from "../../test/setup";

let bodies: unknown[];

function resetAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/auth/Reset_password", async ({ request }) => {
      bodies.push(await request.json());
      return answer();
    }),
  );
}

const refusal = (code: string, detail?: string) =>
  HttpResponse.json({ status: 400, code, title: "Refused", detail }, { status: 400 });

const link = "/reset-password?email=ada%2Boffice%40rosewood.test&token=a%2Fb%2Bc%3D";
const hint = "At least 6 characters, with an upper-case letter, a lower-case letter, a number and a symbol.";
const setNewPassword = () => userEvent.click(screen.getByRole("button", { name: "Set new password" }));

beforeEach(() => {
  bodies = [];
  resetAnswers(() => new HttpResponse(null, { status: 200 }));
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
  );
});

it("sets the new password with the link's email and token, then asks the person to sign in with it", async () => {
  const { router } = renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await setNewPassword();
  expect(await screen.findByText("Your password is changed. Sign in with it now.")).toBeVisible();
  expect(bodies).toEqual([
    { email: "ada+office@rosewood.test", token: "a/b+c=", password: "Chosen!Passw0rd" },
  ]);
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(screen.getByRole("heading", { name: "Sign in to VCare" })).toBeVisible();
});

it("says when the link has expired or been used, and links to asking for a new one", async () => {
  resetAnswers(() => refusal("Auth.InvalidResetLink", "This password reset link is invalid or has expired."));
  renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await setNewPassword();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This link has expired or has been used. Ask for a new one.",
  );
  expect(screen.getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/forgot-password");
});

it("shows why the API refused the password, on the password", async () => {
  resetAnswers(() => refusal("Auth.PasswordRejected", "Passwords must use at least 2 different characters."));
  renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await setNewPassword();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Passwords must use at least 2 different characters.",
  );
  expect(screen.getByLabelText("New password")).toHaveAccessibleDescription(
    `Passwords must use at least 2 different characters. ${hint}`,
  );
});

it("gives the password rules by the new password", async () => {
  renderApp(link);
  expect(await screen.findByLabelText("New password")).toHaveAccessibleDescription(hint);
});

it.each([
  ["Sh!1a", "is too short"],
  ["chosen!passw0rd", "has no upper-case letter"],
  ["CHOSEN!PASSW0RD", "has no lower-case letter"],
  ["Chosen!Password", "has no number"],
  ["ChosenPassw0rd", "has no symbol"],
])("won't send %s, which %s", async (password) => {
  renderApp(link);
  await fillPasswords(password);
  await setNewPassword();
  expect(await screen.findByRole("alert")).toHaveTextContent("That password doesn't follow the rules.");
  expect(screen.getByLabelText("New password")).toHaveAccessibleDescription(
    `That password doesn't follow the rules. ${hint}`,
  );
  expect(bodies).toEqual([]);
});

it("won't send two passwords that don't match", async () => {
  renderApp(link);
  await userEvent.type(await screen.findByLabelText("New password"), "Chosen!Passw0rd");
  await userEvent.type(screen.getByLabelText("Confirm new password"), "Chosen!Passw0rk");
  await setNewPassword();
  expect(await screen.findByRole("alert")).toHaveTextContent("The two passwords don't match.");
  expect(screen.getByLabelText("Confirm new password")).toHaveAccessibleDescription(
    "The two passwords don't match.",
  );
  expect(bodies).toEqual([]);
});

it("can't be sent twice while it's saving", async () => {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  resetAnswers(async () => {
    await answered;
    return new HttpResponse(null, { status: 200 });
  });
  renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await setNewPassword();

  const button = screen.getByRole("button", { name: "Set new password" });
  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
  await sendAgain(button, screen.getByLabelText("Confirm new password"));
  answer();
  expect(await screen.findByText("Your password is changed. Sign in with it now.")).toBeVisible();
  expect(bodies).toHaveLength(1);
});

it("asks whoever is signed in to sign out first, then sets the password from the same link", async () => {
  const api = signedIn();
  const { router } = renderApp(link);
  expect(await screen.findByText("You're signed in as Ada Lovelace. Sign out to continue.")).toBeVisible();
  expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByLabelText("New password")).toHaveFocus();
  expect(api.logouts).toBe(1);
  expect(router.state.location.pathname).toBe("/reset-password");
  expect(router.state.location.search).toEqual({ email: "ada+office@rosewood.test", token: "a/b+c=" });

  await fillPasswords("Chosen!Passw0rd");
  await setNewPassword();
  expect(await screen.findByText("Your password is changed. Sign in with it now.")).toBeVisible();
  expect(bodies).toEqual([
    { email: "ada+office@rosewood.test", token: "a/b+c=", password: "Chosen!Passw0rd" },
  ]);
});
