import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { fillPasswords, renderApp, sendAgain, signedIn } from "../../test/render";
import { server } from "../../test/setup";

let lastBody: unknown;
let acceptCalls: number;

function acceptAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/auth/accept-invite", async ({ request }) => {
      acceptCalls++;
      lastBody = await request.json();
      return answer();
    }),
  );
}

const refusal = (code: string, detail?: string) =>
  HttpResponse.json({ status: 400, code, title: "Refused", detail }, { status: 400 });

const link = "/accept-invite?email=ola%2Bnew%40staff.test&token=a%2Fb%2Bc";
const accept = () => userEvent.click(screen.getByRole("button", { name: "Set password and continue" }));

beforeEach(() => {
  lastBody = undefined;
  acceptCalls = 0;
  acceptAnswers(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
  );
});

it("asks the new member of staff to set their password", async () => {
  renderApp(link);
  expect(await screen.findByRole("heading", { name: "Set your password" })).toBeVisible();
});

it("sends exactly what the API expects to accept an invitation", async () => {
  renderApp("/accept-invite?email=ola%2Bnew%40staff.test&token=a%2Fb%2Bc");
  await fillPasswords("Chosen!Passw0rd");
  await userEvent.click(screen.getByRole("button", { name: "Set password and continue" }));
  await waitFor(() => expect(acceptCalls).toBe(1));
  expect(lastBody).toEqual({ email: "ola+new@staff.test", token: "a/b+c", password: "Chosen!Passw0rd" });
});

it("then asks them to sign in with the username from their invitation", async () => {
  const { router } = renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await accept();
  expect(
    await screen.findByText("Your password is set. Sign in with the username in your invitation email."),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe("/sign-in");
});

it("says when the invitation has expired or been used", async () => {
  acceptAnswers(() => refusal("Auth.InvalidInvitation", "This invitation is invalid or has expired."));
  renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await accept();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This invitation has expired or has been used. Ask your manager to invite you again.",
  );
});

it("shows why the API refused the password, on the password", async () => {
  acceptAnswers(() =>
    refusal("Auth.PasswordRejected", "Passwords must use at least 2 different characters."),
  );
  renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await accept();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Passwords must use at least 2 different characters.",
  );
  expect(screen.getByLabelText("New password")).toHaveAccessibleDescription(
    /^Passwords must use at least 2 different characters\./,
  );
});

it("can't be sent twice while it's saving", async () => {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  acceptAnswers(async () => {
    await answered;
    return new HttpResponse(null, { status: 204 });
  });
  renderApp(link);
  await fillPasswords("Chosen!Passw0rd");
  await accept();

  const button = screen.getByRole("button", { name: "Set password and continue" });
  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
  await sendAgain(button, screen.getByLabelText("Confirm new password"));
  answer();
  expect(
    await screen.findByText("Your password is set. Sign in with the username in your invitation email."),
  ).toBeVisible();
  expect(acceptCalls).toBe(1);
});

it("asks whoever is signed in to sign out first, then accepts the invitation from the same link", async () => {
  const api = signedIn();
  const { router } = renderApp(link);
  expect(await screen.findByText("You're signed in as Ada Lovelace. Sign out to continue.")).toBeVisible();
  expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByLabelText("New password")).toHaveFocus();
  expect(api.logouts).toBe(1);
  expect(router.state.location.pathname).toBe("/accept-invite");
  expect(router.state.location.search).toEqual({ email: "ola+new@staff.test", token: "a/b+c" });

  await fillPasswords("Chosen!Passw0rd");
  await accept();
  expect(
    await screen.findByText("Your password is set. Sign in with the username in your invitation email."),
  ).toBeVisible();
  expect(lastBody).toEqual({ email: "ola+new@staff.test", token: "a/b+c", password: "Chosen!Passw0rd" });
});
