import { describe, expect, it } from "vitest";
import { formatHomeTime, formatInstant, isKnownZone, nowInZone, zoneLabel } from "./time";

it("runs with the device zone set to Auckland, so no test can pass by using it", () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Pacific/Auckland");
});

describe("formatHomeTime", () => {
  it("shows a wall-clock time exactly as the API sent it", () => {
    expect(formatHomeTime("2026-11-30T08:05:00", "time")).toBe("08:05");
    expect(formatHomeTime("1940-02-03T00:00:00", "date")).toBe("3 Feb 1940");
    expect(formatHomeTime("2026-11-30T20:00:00", "dateTime")).toBe("30 Nov 2026, 20:00");
  });
  it("writes September as Sep and midnight as 00", () => {
    expect(formatHomeTime("2026-09-03T00:05:00", "dateTime")).toBe("3 Sep 2026, 00:05");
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
  it("accepts fractions of a second and numeric offsets", () => {
    expect(formatInstant("2026-11-30T07:30:00.1234567Z", "Europe/London", "time")).toBe("07:30");
    expect(formatInstant("2026-11-30T02:30:00-05:00", "Europe/London", "time")).toBe("07:30");
    expect(formatInstant("2026-11-30T08:30:00+01:00", "Europe/London", "time")).toBe("07:30");
  });
  it("refuses a date with no time, a lowercase z and an impossible date", () => {
    const message = "Expected a UTC time ending in Z or an offset";
    expect(() => formatInstant("2026-11-30", "Europe/London", "date")).toThrow(message);
    expect(() => formatInstant("2026-11-30T07:30:00z", "Europe/London", "time")).toThrow(message);
    expect(() => formatInstant("2026-13-45T07:30:00Z", "Europe/London", "time")).toThrow(message);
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

// The API takes any zone .NET can resolve, such as this Windows ID, which a browser's Intl can't use.
describe("a zone the browser doesn't know", () => {
  const windowsId = "GMT Standard Time";

  it("is told apart from the zones it does know", () => {
    expect(isKnownZone(windowsId)).toBe(false);
    expect(isKnownZone("Europe/London")).toBe(true);
    expect(isKnownZone("UTC")).toBe(true);
  });
  it("reads the clock in UTC instead of throwing", () => {
    expect(nowInZone(windowsId, new Date("2026-07-01T09:42:10Z"))).toEqual({
      date: "1 Jul 2026",
      time: "09:42",
    });
  });
  it("shows an instant in UTC instead of throwing", () => {
    expect(formatInstant("2026-07-01T07:30:00Z", windowsId, "dateTime")).toBe("1 Jul 2026, 07:30");
  });
  it("is named as not recognised", () => {
    expect(zoneLabel(windowsId)).toBe("GMT Standard Time (not recognised)");
  });
});
