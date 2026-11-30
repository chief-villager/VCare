import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { components } from "@vcare/api";
import { latestLinkTo } from "./mailpit";

type Registration = components["schemas"]["RegisterCareHomeRequest"];
type LoginResponse = components["schemas"]["LoginResponse"];

export interface NewHome extends Registration {
  /** Makes the home's names and addresses its own, as every test registers one. */
  id: string;
}

/** A care home and its first administrator, not yet registered. */
export function newHome(): NewHome {
  const id = Date.now().toString(36);
  return {
    id,
    careHome: {
      name: `Rowan House ${id}`,
      address: "1 Rowan Lane, Leeds LS1 4AB",
      email: `office.${id}@e2e.test`,
      timeZoneId: "Europe/London",
    },
    admin: {
      firstName: "Ada",
      lastName: "Admin",
      email: `admin.${id}@e2e.test`,
      phoneNumber: "0113 496 0000",
      address: "2 Rowan Lane, Leeds LS1 4AB",
      userName: `admin.${id}`,
      password: "E2e!Passw0rd",
    },
  };
}

/** Registers a new home through the API, and confirms its admin's email from the link sent. */
export async function registerVerifiedHome(request: APIRequestContext): Promise<NewHome> {
  const { id, ...registration } = newHome();
  await expect(await request.post("/api/carehome", { data: registration })).toBeOK();
  // The link is to the app's page, which passes the address and token on to the API.
  const link = new URL(await latestLinkTo(registration.admin.email, "/verify-email"));
  await expect(await request.get("/api/auth/verify-email", { params: link.searchParams })).toBeOK();
  return { id, ...registration };
}

/** Signs in through the API, as a phone app does, for setting things up. */
export async function accessToken(request: APIRequestContext, userName: string, password: string) {
  const login = await request.post("/api/auth/login", { data: { userName, password } });
  await expect(login).toBeOK();
  return ((await login.json()) as LoginResponse).accessToken;
}

/** Signs in on the sign-in page, which is open. */
export async function signIn(page: Page, userName: string, password: string) {
  await page.getByLabel("Username", { exact: true }).fill(userName);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
