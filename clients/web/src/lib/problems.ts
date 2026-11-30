import { toProblem, type ApiProblem } from "@vcare/api";
import type { ParseKeys } from "i18next";
import i18n from "../i18n";

// Each problem code the app explains in its own words, and the message that explains it.
const messages: Partial<Record<string, ParseKeys>> = {
  "Auth.InvalidCredentials": "problems.invalidCredentials",
  "Auth.LockedOut": "problems.lockedOut",
  "Auth.Deactivated": "problems.deactivated",
  "Auth.EmailNotConfirmed": "problems.emailNotConfirmed",
  "Auth.InvalidResetLink": "problems.invalidResetLink",
  "Auth.InvalidVerificationLink": "problems.invalidVerificationLink",
  "Auth.InvalidInvitation": "problems.invalidInvitation",
  "Auth.EmailRegistered": "problems.emailRegistered",
  "Auth.UsernameTaken": "problems.usernameTaken",
  "CareHomes.InvalidTimeZone": "problems.invalidTimeZone",
  "Staffs.PasswordRequired": "problems.passwordRequired",
};

interface MessageOptions {
  /**
   * What to say to a 429, for a request whose limit isn't the sign-in routes' minute, such as
   * the routes that send emails.
   */
  tooManyRequests?: ParseKeys;
}

/**
 * What to tell the person about a failed request: the app's message for its code, else the API's
 * own `detail`, else a general message. A 429 comes from the rate limiter, with no code.
 */
export function messageForProblem(
  problem: ApiProblem,
  { tooManyRequests = "problems.tooManyAttempts" }: MessageOptions = {},
): string {
  const key = problem.code === null ? undefined : messages[problem.code];
  if (key !== undefined) return i18n.t(key);
  if (problem.status === 429) return i18n.t(tooManyRequests);
  return problem.detail ?? i18n.t("problems.generic");
}

/** Waits for a request, and gives its problem if it failed, or null if it succeeded. */
export async function problemOf(
  request: Promise<{ response: Response; error?: unknown }>,
): Promise<ApiProblem | null> {
  try {
    const { response, error } = await request;
    return response.ok ? null : toProblem(response.status, error);
  } catch {
    // The request never got an answer.
    return toProblem(0, null);
  }
}
