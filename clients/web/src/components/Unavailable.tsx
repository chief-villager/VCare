import { CloudOff } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Shown when the API can't be reached to find out whether anyone is signed in. */
export function Unavailable({ onTryAgain }: { onTryAgain: () => void }) {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-xl p-8">
      <div className="rounded-lg border border-border bg-surface p-6">
        <CloudOff aria-hidden className="mb-3 size-8 text-text-muted" />
        <h1 className="text-xl font-semibold">{t("unavailable.heading")}</h1>
        <p className="mt-2">{t("unavailable.body")}</p>
        <button
          type="button"
          onClick={onTryAgain}
          className="mt-6 rounded-md bg-accent px-4 py-2 font-semibold text-on-accent"
        >
          {t("unavailable.tryAgain")}
        </button>
      </div>
    </main>
  );
}
