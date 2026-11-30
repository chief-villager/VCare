import { CloudOff } from "lucide-react";
import { useTranslation } from "react-i18next";

const messages = {
  // The API couldn't be reached to find out whether anyone is signed in.
  unreachable: { heading: "unavailable.heading", body: "unavailable.body" },
  // The last sign-out never reached the API, and still can't.
  signOutOwed: { heading: "signOutOwed.heading", body: "signOutOwed.body" },
} as const;

/** Shown in place of the app when it can't go on until the API can be reached. */
export function Unavailable({
  reason = "unreachable",
  onTryAgain,
}: {
  reason?: keyof typeof messages;
  onTryAgain: () => void;
}) {
  const { t } = useTranslation();
  const { heading, body } = messages[reason];
  return (
    <main className="mx-auto max-w-xl p-8">
      <div className="rounded-lg border border-border bg-surface p-6">
        <CloudOff aria-hidden className="mb-3 size-8 text-text-muted" />
        <div role="alert">
          <h1 className="text-xl font-semibold">{t(heading)}</h1>
          <p className="mt-2">{t(body)}</p>
        </div>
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
