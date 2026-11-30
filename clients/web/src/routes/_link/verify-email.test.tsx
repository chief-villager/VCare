import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { StrictMode } from "react";
import { beforeEach, expect, it } from "vitest";
import { app, renderApp, sendAgain, signedIn } from "../../test/render";
import { server } from "../../test/setup";

let verifyCalls: number;
let verifyQueries: Record<string, string>[];
let resendBodies: unknown[];

function verifyAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.get("*/api/auth/verify-email", ({ request }) => {
      verifyCalls++;
      verifyQueries.push(Object.fromEntries(new URL(request.url).searchParams));
      return answer();
    }),
  );
}

beforeEach(() => {
  verifyCalls = 0;
  verifyQueries = [];
  resendBodies = [];
  verifyAnswers(() => HttpResponse.json("Email verified. You can now sign in."));
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
    http.post("*/api/auth/verify-email/resend", async ({ request }) => {
      resendBodies.push(await request.json());
      return new HttpResponse(null, { status: 202 });
    }),
  );
});

it("confirms an email once, even when the page mounts twice", async () => {
  render(<StrictMode>{app("/verify-email?email=a%40b.test&token=tok")}</StrictMode>);
  expect(await screen.findByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  expect(verifyCalls).toBe(1);
});

it("sends the link's email and token, and then links to signing in", async () => {
  renderApp("/verify-email?email=ola%2Bnew%40staff.test&token=a%2Fb%2Bc%3D");
  expect(await screen.findByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  expect(verifyQueries).toEqual([{ email: "ola+new@staff.test", token: "a/b+c=" }]);
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
});

it("says it's confirming while it waits for the API", async () => {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  verifyAnswers(async () => {
    await answered;
    return HttpResponse.json("Email verified. You can now sign in.");
  });
  renderApp("/verify-email?email=a%40b.test&token=tok");
  expect(await screen.findByText("Confirming your email address…")).toHaveRole("status");
  answer();
  expect(await screen.findByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  expect(screen.queryByText("Confirming your email address…")).not.toBeInTheDocument();
});

it("says when the link has expired or been used, and offers to send a new one", async () => {
  verifyAnswers(() =>
    HttpResponse.json(
      { status: 400, code: "Auth.InvalidVerificationLink", title: "Refused" },
      { status: 400 },
    ),
  );
  renderApp("/verify-email?email=a%40b.test&token=old");
  expect(await screen.findByRole("alert")).toHaveTextContent("This link has expired or has been used.");
  expect(screen.getByLabelText("Email")).toHaveValue("a@b.test");

  await userEvent.click(screen.getByRole("button", { name: "Send the link again" }));
  expect(await screen.findByText("If that address needs confirming, we've sent a new link.")).toBeVisible();
  expect(resendBodies).toEqual([{ email: "a@b.test" }]);
});

it("can't send the new link twice while it's sending", async () => {
  verifyAnswers(() =>
    HttpResponse.json(
      { status: 400, code: "Auth.InvalidVerificationLink", title: "Refused" },
      { status: 400 },
    ),
  );
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  server.use(
    http.post("*/api/auth/verify-email/resend", async ({ request }) => {
      resendBodies.push(await request.json());
      await answered;
      return new HttpResponse(null, { status: 202 });
    }),
  );
  renderApp("/verify-email?email=a%40b.test&token=old");
  const button = await screen.findByRole("button", { name: "Send the link again" });
  await userEvent.click(button);

  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
  await sendAgain(button, screen.getByLabelText("Email"));
  answer();
  expect(await screen.findByText("If that address needs confirming, we've sent a new link.")).toBeVisible();
  expect(resendBodies).toHaveLength(1);
});

it("confirms the email while someone is signed in, and stays on the page", async () => {
  signedIn();
  const { router } = renderApp("/verify-email?email=ola%2Bnew%40staff.test&token=a%2Fb%2Bc%3D");
  expect(await screen.findByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  expect(verifyQueries).toEqual([{ email: "ola+new@staff.test", token: "a/b+c=" }]);
  expect(router.state.location.pathname).toBe("/verify-email");
});
