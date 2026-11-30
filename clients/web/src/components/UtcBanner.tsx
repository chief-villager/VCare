import { Link } from "@tanstack/react-router";
import { ClockExclamationPoint } from "lucide-react";
import { useTranslation } from "react-i18next";

/** On every page while the home's clock is still UTC, as homes moved from the old system are. */
export function UtcBanner({ timeZoneId }: { timeZoneId: string }) {
  const { t } = useTranslation();
  if (timeZoneId !== "UTC") return null;
  return (
    <div className="flex items-center gap-2 border-b border-due bg-due-bg px-4 py-2 text-due">
      <ClockExclamationPoint aria-hidden className="size-5 shrink-0" />
      <p>
        {t("utcBanner.message")}{" "}
        <Link to="/settings" className="font-semibold underline underline-offset-2">
          {t("utcBanner.link")}
        </Link>
      </p>
    </div>
  );
}
