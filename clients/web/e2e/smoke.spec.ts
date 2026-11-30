import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { accessToken, newHome, registerVerifiedHome, signIn } from "./homes";
import { latestLinkTo } from "./mailpit";

test("a new home registers, confirms its email, signs in and finds its clock", async ({ page }) => {
  const { careHome, admin } = newHome();
  await page.goto("/register");
  await page.getByLabel("Name", { exact: true }).fill(careHome.name);
  await page.getByLabel("Address", { exact: true }).fill(careHome.address);
  await page.getByLabel("Email", { exact: true }).fill(careHome.email);
  await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue("Europe/London");
  await page.getByLabel("I've checked the time zone.").check();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("First name").fill(admin.firstName);
  await page.getByLabel("Last name").fill(admin.lastName);
  await page.getByLabel("Email", { exact: true }).fill(admin.email);
  await page.getByLabel("Phone").fill(admin.phoneNumber);
  await page.getByLabel("Address", { exact: true }).fill(admin.address);
  await page.getByLabel("Username").fill(admin.userName);
  await page.getByLabel("New password", { exact: true }).fill(admin.password);
  await page.getByLabel("Confirm new password").fill(admin.password);
  await page.getByRole("button", { name: "Register care home" }).click();
  await expect(page.getByText(`We've sent a link to ${admin.email}`)).toBeVisible();

  await page.goto(await latestLinkTo(admin.email, "/verify-email"));
  await expect(page.getByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  await page.getByRole("link", { name: "Sign in" }).click();
  await signIn(page, admin.userName, admin.password);
  await expect(page.getByText(careHome.name)).toBeVisible();
  await expect(page.getByText("UK time")).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue("Europe/London");

  await page.getByRole("button", { name: `${admin.firstName} ${admin.lastName}` }).click();
  // The page signs out at once; the API is told on the way.
  const loggedOut = page.waitForResponse("/api/auth/logout");
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to VCare" })).toBeVisible();
  expect((await loggedOut).status()).toBe(204);
});

test("an invited carer sets a password and is sent to the carer app", async ({ page, request }) => {
  const { id, admin } = await registerVerifiedHome(request);
  const token = await accessToken(request, admin.userName, admin.password);
  const carer = { email: `ola.${id}@e2e.test`, userName: `ola.${id}`, password: "Chosen!Passw0rd" };
  // No password, so the API emails an invitation to choose one.
  const invited = await request.post("/api/staff", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      firstName: "Ola",
      lastName: "Nowak",
      email: carer.email,
      phoneNumber: "0113 496 0001",
      address: "3 Rowan Lane, Leeds LS1 4AB",
      role: "Carer",
      userName: carer.userName,
    },
  });
  await expect(invited).toBeOK();

  await page.goto(await latestLinkTo(carer.email, "/accept-invite"));
  await page.getByLabel("New password", { exact: true }).fill(carer.password);
  await page.getByLabel("Confirm new password").fill(carer.password);
  await page.getByRole("button", { name: "Set password and continue" }).click();
  await expect(
    page.getByText("Your password is set. Sign in with the username in your invitation email."),
  ).toBeVisible();
  await signIn(page, carer.userName, carer.password);
  await expect(page.getByText(/Use the carer app on your phone or tablet/)).toBeVisible();
});

test("the signed-out pages and the shell pass an accessibility check", async ({ page, request }) => {
  const signedOut = [
    ["/sign-in", "Sign in to VCare"],
    ["/forgot-password", "Reset your password"],
    ["/register", "Register a care home"],
  ] as const;
  for (const [path, heading] of signedOut) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSeriousViolations(page);
  }

  const { careHome, admin } = await registerVerifiedHome(request);
  await page.goto("/sign-in");
  await signIn(page, admin.userName, admin.password);
  await expect(page.getByText(careHome.name)).toBeVisible();

  // Each opened afresh, so the session comes back from the refresh cookie each time.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: `Welcome, ${admin.firstName}` })).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.goto("/settings");
  await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue(careHome.timeZoneId);
  await expectNoSeriousViolations(page);
});

test("a page whose access token is refused renews the session and still shows its data", async ({
  page,
  request,
}) => {
  const { careHome, admin } = await registerVerifiedHome(request);
  await page.goto("/sign-in");
  await signIn(page, admin.userName, admin.password);
  await expect(page.getByText(careHome.name)).toBeVisible();

  // The next load of the home is refused once, as when the access token has expired. The retry
  // after the renewal, and everything else, goes through to the API.
  let refused = 0;
  await page.route("**/api/carehome/me", async (route) => {
    if (refused === 0 && route.request().method() === "GET") {
      refused++;
      await route.fulfill({
        status: 401,
        contentType: "application/problem+json",
        json: { status: 401, title: "Unauthorized" },
      });
    } else {
      await route.fallback();
    }
  });
  const refreshed = page.waitForResponse(
    (response) => response.url().endsWith("/api/auth/refresh") && response.request().method() === "POST",
  );
  await page.getByRole("link", { name: "Settings" }).click();

  expect((await refreshed).status()).toBe(200);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(careHome.name);
  expect(refused).toBe(1);
});

test("signing out sticks: opening VCare again finds nobody signed in", async ({ page, request }) => {
  const { careHome, admin } = await registerVerifiedHome(request);
  await page.goto("/sign-in");
  await signIn(page, admin.userName, admin.password);
  await expect(page.getByText(careHome.name)).toBeVisible();

  await page.getByRole("button", { name: `${admin.firstName} ${admin.lastName}` }).click();
  const loggedOut = page.waitForResponse("**/api/auth/logout");
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  expect((await loggedOut).status()).toBe(204);
  await expect(page.getByRole("heading", { name: "Sign in to VCare" })).toBeVisible();

  // The logout cleared the refresh cookie, so the refresh a reload starts with is refused.
  const refreshed = page.waitForResponse("**/api/auth/refresh");
  await page.goto("/");
  expect((await refreshed).status()).toBe(401);
  await expect(page.getByRole("heading", { name: "Sign in to VCare" })).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByText(careHome.name)).toBeHidden();
});

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}
