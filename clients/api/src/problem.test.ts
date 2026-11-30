import { expect, it } from "vitest";
import { toProblem } from "./problem";

it("reads the code, title and detail from problem details", () => {
  expect(toProblem(404, { title: "Not Found", status: 404, detail: "x", code: "Patients.NotFound" })).toEqual(
    { status: 404, code: "Patients.NotFound", title: "Not Found", detail: "x" },
  );
});

it("falls back when the body isn't problem details", () => {
  expect(toProblem(500, "oops")).toEqual({ status: 500, code: null, title: "Error", detail: null });
});
