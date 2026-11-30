import type { ApiProblem } from "@vcare/api";
import type { ParseKeys } from "i18next";
import i18n from "../i18n";

// Each problem code the app explains in its own words, and the message that explains it.
const messages: Partial<Record<string, ParseKeys>> = {};

/**
 * What to tell the person about a failed request: the app's message for its code, else the API's
 * own `detail`, else a general message.
 */
export function messageForProblem(problem: ApiProblem): string {
  const key = problem.code === null ? undefined : messages[problem.code];
  if (key !== undefined) return i18n.t(key);
  return problem.detail ?? i18n.t("problems.generic");
}
