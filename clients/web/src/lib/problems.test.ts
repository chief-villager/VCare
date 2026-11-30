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
