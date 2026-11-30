export type TimeStyle = "time" | "date" | "dateTime";

const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const wallClock = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

function format(date: Date, timeZone: string, style: TimeStyle): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const month = months[Number(get("month")) - 1] ?? "";
  const day = `${Number(get("day"))} ${month} ${get("year")}`;
  const time = `${get("hour")}:${get("minute")}`;
  switch (style) {
    case "time":
      return time;
    case "date":
      return day;
    case "dateTime":
      return `${day}, ${time}`;
  }
}

/** Formats a wall-clock value from the API (no offset) exactly as sent, with no zone conversion. */
export function formatHomeTime(wallClockValue: string, style: TimeStyle): string {
  const match = wallClock.exec(wallClockValue);
  if (!match) {
    throw new Error("Expected a wall-clock time without an offset");
  }
  const [year, month, day, hour, minute, second] = match.slice(1).map((n) => Number(n ?? 0));
  const asUtc = new Date(
    Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0, second ?? 0),
  );
  return format(asUtc, "UTC", style);
}

/** Formats an instant (ending in Z or an offset) in the named IANA zone. */
export function formatInstant(utc: string, timeZone: string, style: TimeStyle): string {
  const date = new Date(utc);
  if (!instant.test(utc) || Number.isNaN(date.getTime())) {
    throw new Error("Expected a UTC time ending in Z or an offset");
  }
  return format(date, timeZone, style);
}

/** The header clock: today's date and the time in the home's zone. */
export function nowInZone(timeZone: string, now: Date = new Date()): { date: string; time: string } {
  return { date: format(now, timeZone, "date"), time: format(now, timeZone, "time") };
}

/** Names a zone the way a carer would say it: "UK time", "New York time". */
export function zoneLabel(timeZoneId: string): string {
  if (timeZoneId === "Europe/London") return "UK time";
  const last = timeZoneId.split("/").pop() ?? timeZoneId;
  return `${last.replace(/_/g, " ")} time`;
}
