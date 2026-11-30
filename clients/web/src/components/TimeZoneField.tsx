import { isKnownZone, nowInZone } from "@vcare/domain";
import { CircleAlert } from "lucide-react";
import { forwardRef, useId, useMemo, useState, type FocusEventHandler } from "react";
import { useTranslation } from "react-i18next";

interface TimeZoneFieldProps {
  value: string;
  onChange: (zone: string) => void;
  label: string;
  /** What's wrong with the chosen zone. */
  error?: string;
  name?: string;
  onBlur?: FocusEventHandler<HTMLSelectElement>;
}

/** Every zone to choose from. A runtime may leave out `UTC`, and a home can be on either. */
function allZones(): string[] {
  const known = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return [...new Set([...known, "UTC", "Europe/London"])].sort();
}

/** A text box that narrows a list of time zones, each with the time it is there now. */
export const TimeZoneField = forwardRef<HTMLSelectElement, TimeZoneFieldProps>(function TimeZoneField(
  { value, onChange, label, error, name, onBlur },
  ref,
) {
  const { t } = useTranslation();
  const id = useId();
  const errorId = `${id}-error`;
  const [search, setSearch] = useState("");
  const listed = useMemo(allZones, []);
  // The chosen zone may be one this browser doesn't list, such as a Windows ID the API took. It
  // stays a choice, or the field would show the first zone as chosen instead.
  const zones = value === "" || listed.includes(value) ? listed : [...listed, value].sort();
  const valueKnown = isKnownZone(value);

  // Typing "new york" finds America/New_York. The chosen zone always stays in the list.
  const words = search.toLowerCase().replace(/_/g, " ").split(/\s+/).filter(Boolean);
  const shown = zones.filter(
    (zone) =>
      zone === value ||
      words.every((word) => zone.toLowerCase().replace(/_/g, " ").includes(word)),
  );
  const now = new Date();

  return (
    <div className="space-y-1">
      <label htmlFor={`${id}-search`} className="block font-semibold">
        {t("timeZone.search")}
      </label>
      <input
        id={`${id}-search`}
        type="search"
        autoComplete="off"
        spellCheck={false}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="block w-full rounded-md border border-control-border bg-surface px-3 py-2"
      />
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <select
        id={id}
        ref={ref}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error === undefined ? undefined : errorId}
        className="block w-full rounded-md border border-control-border bg-surface px-3 py-2 aria-[invalid=true]:border-missed"
      >
        {shown.map((zone) => (
          <option key={zone} value={zone}>
            {zone === value && !valueKnown
              ? t("timeZone.notRecognised", { zone })
              : t("timeZone.option", { zone, time: nowInZone(zone, now).time })}
          </option>
        ))}
      </select>
      {error !== undefined && (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-missed">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
});
