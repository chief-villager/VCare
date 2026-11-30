import { expect, it } from "vitest";
import { isRefusal, toProblem } from "./problem";

it("reads the code, title and detail from problem details", () => {
  expect(toProblem(404, { title: "Not Found", status: 404, detail: "x", code: "Patients.NotFound" })).toEqual(
    { status: 404, code: "Patients.NotFound", title: "Not Found", detail: "x" },
  );
});

it("falls back when the body isn't problem details", () => {
  expect(toProblem(500, "oops")).toEqual({ status: 500, code: null, title: "Error", detail: null });
});

it("counts a 4xx other than 429 as a refusal, and anything else as a failure to answer", () => {
  expect([400, 401, 403, 404, 409].map(isRefusal)).toEqual([true, true, true, true, true]);
  expect([429, 500, 502, 503, 0].map(isRefusal)).toEqual([false, false, false, false, false]);
});
