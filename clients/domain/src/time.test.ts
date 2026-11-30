import { describe, expect, it } from "vitest";
import { formatHomeTime, formatInstant, nowInZone, zoneLabel } from "./time";

describe("formatHomeTime", () => {
  it("shows a wall-clock time exactly as the API sent it", () => {
    expect(formatHomeTime("2026-11-30T08:05:00", "time")).toBe("08:05");
    expect(formatHomeTime("1940-02-03T00:00:00", "date")).toBe("3 Feb 1940");
    expect(formatHomeTime("2026-11-30T20:00:00", "dateTime")).toBe("30 Nov 2026, 20:00");
  });
  it("refuses a UTC time, so the two kinds can't be mixed up", () => {
    expect(() => formatHomeTime("2026-11-30T08:05:00Z", "time")).toThrow(
      "Expected a wall-clock time without an offset",
    );
    expect(() => formatHomeTime("2026-11-30T08:05:00+01:00", "time")).toThrow();
  });
});

describe("formatInstant", () => {
  it("shows a UTC time on the home's clock, summer and winter", () => {
    expect(formatInstant("2026-07-01T07:30:00Z", "Europe/London", "time")).toBe("08:30");
    expect(formatInstant("2026-12-01T07:30:00Z", "Europe/London", "time")).toBe("07:30");
    expect(formatInstant("2026-12-01T23:30:00Z", "Europe/London", "date")).toBe("1 Dec 2026");
  });
  it("refuses a time with no zone", () => {
    expect(() => formatInstant("2026-12-01T07:30:00", "Europe/London", "time")).toThrow(
      "Expected a UTC time ending in Z or an offset",
    );
  });
});

it("reads the clock in the home's zone, not the device's", () => {
  expect(nowInZone("Europe/London", new Date("2026-07-01T09:42:10Z"))).toEqual({
    date: "1 Jul 2026",
    time: "10:42",
  });
});

it("names the zone the way a carer would say it", () => {
  expect(zoneLabel("Europe/London")).toBe("UK time");
  expect(zoneLabel("America/New_York")).toBe("New York time");
  expect(zoneLabel("UTC")).toBe("UTC time");
});
