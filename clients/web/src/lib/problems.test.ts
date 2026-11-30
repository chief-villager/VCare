import { expect, it } from "vitest";
import { messageForProblem } from "./problems";

it("shows the API's own words for a code the app doesn't know", () => {
  const problem = { status: 409, code: "Residents.Something", title: "Conflict", detail: "That clashes." };
  expect(messageForProblem(problem)).toBe("That clashes.");
});

it("falls back to a general message when the API said nothing more", () => {
  const problem = { status: 500, code: null, title: "Error", detail: null };
  expect(messageForProblem(problem)).toBe("Something went wrong. Try again.");
});

it("explains a code the app knows in its own words, not the API's", () => {
  const problem = {
    status: 401,
    code: "Auth.InvalidCredentials",
    title: "Unauthorized",
    detail: "invalid login credentials",
  };
  expect(messageForProblem(problem)).toBe("That username and password don't match.");
});

it("says to wait a minute after too many attempts", () => {
  const problem = { status: 429, code: null, title: "Error", detail: null };
  expect(messageForProblem(problem)).toBe(
    "Too many attempts from this device. Wait a minute, then try again.",
  );
});

it("lets a form whose limit is longer say so after too many attempts", () => {
  const problem = { status: 429, code: null, title: "Error", detail: null };
  expect(messageForProblem(problem, { tooManyRequests: "problems.tooManyLinks" })).toBe(
    "Too many links asked for from this device. Wait 15 minutes, then try again.",
  );
});
