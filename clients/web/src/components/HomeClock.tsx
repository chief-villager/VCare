import { nowInZone, zoneLabel } from "@vcare/domain";
import { useEffect, useState } from "react";

/** The time in the care home, so the office and the floor read the same clock. */
export function HomeClock({ timeZoneId }: { timeZoneId: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const ticking = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(ticking);
  }, []);

  return (
    <p className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="font-mono text-lg font-semibold">{nowInZone(timeZoneId, now).time}</span>
      <span className="text-sm text-text-muted">{zoneLabel(timeZoneId)}</span>
    </p>
  );
}
