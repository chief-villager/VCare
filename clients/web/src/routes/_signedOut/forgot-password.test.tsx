import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { renderApp, sendAgain } from "../../test/render";
import { server } from "../../test/setup";

let bodies: unknown[];

function forgotPasswordAnswers(answer: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/auth/forgot-password", async ({ request }) => {
      bodies.push(await request.json());
      return answer();
    }),
  );
}

const sent = "If an account uses that address, we've sent a link to reset the password.";

beforeEach(() => {
  bodies = [];
  forgotPasswordAnswers(() => new HttpResponse(null, { status: 202 }));
  server.use(
    http.post("*/api/auth/refresh", () =>
      HttpResponse.json({ status: 401, code: "Auth.NoRefreshToken" }, { status: 401 }),
    ),
  );
});

it("sends a link, and says so whether or not an account uses the address", async () => {
  renderApp("/forgot-password");
  await userEvent.type(await screen.findByLabelText("Email"), "ada@rosewood.test");
  await userEvent.click(screen.getByRole("button", { name: "Send link" }));
  expect(await screen.findByText(sent)).toBeVisible();
  expect(bodies).toEqual([{ email: "ada@rosewood.test" }]);
});

it("asks for the email address before sending anything", async () => {
  renderApp("/forgot-password");
  await userEvent.click(await screen.findByRole("button", { name: "Send link" }));
  expect(await screen.findByLabelText("Email")).toHaveAccessibleDescription("Enter your email address.");
  expect(screen.getByRole("alert")).toHaveTextContent("Enter your email address.");
  expect(bodies).toEqual([]);
});

it("says to wait 15 minutes when too many links have been asked for", async () => {
  forgotPasswordAnswers(() => new HttpResponse(null, { status: 429 }));
  renderApp("/forgot-password");
  await userEvent.type(await screen.findByLabelText("Email"), "ada@rosewood.test");
  await userEvent.click(screen.getByRole("button", { name: "Send link" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Too many links asked for from this device. Wait 15 minutes, then try again.",
  );
  expect(screen.queryByText(sent)).not.toBeInTheDocument();
});

it("can't be sent twice while it's sending", async () => {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  forgotPasswordAnswers(async () => {
    await answered;
    return new HttpResponse(null, { status: 202 });
  });
  renderApp("/forgot-password");
  await userEvent.type(await screen.findByLabelText("Email"), "ada@rosewood.test");
  const button = screen.getByRole("button", { name: "Send link" });
  await userEvent.click(button);

  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
  await sendAgain(button, screen.getByLabelText("Email"));
  answer();
  expect(await screen.findByText(sent)).toBeVisible();
  expect(bodies).toHaveLength(1);
});

it("links back to signing in", async () => {
  renderApp("/forgot-password");
  expect(await screen.findByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/sign-in");
});
