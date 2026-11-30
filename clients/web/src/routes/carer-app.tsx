import { createFileRoute, redirect } from "@tanstack/react-router";
import { Smartphone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { isAdmin, useSession } from "../lib/session";

/** Where a carer who signs in to the office app lands. */
export const Route = createFileRoute("/carer-app")({
  beforeLoad: ({ context: { session } }) => {
    if (session.me === null) throw redirect({ to: "/sign-in" });
    if (isAdmin(session.me)) throw redirect({ to: "/" });
  },
  component: CarerApp,
});

function CarerApp() {
  const { t } = useTranslation();
  const { signOut } = useSession();
  return (
    <main id="main" className="mx-auto max-w-xl p-8">
      <div className="rounded-lg border border-border bg-surface p-6">
        <Smartphone aria-hidden className="mb-3 size-8 text-text-muted" />
        <h1 className="text-xl font-semibold">{t("carerApp.heading")}</h1>
        <p className="mt-2">{t("carerApp.message")}</p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-6 rounded-md bg-accent px-4 py-2 font-semibold text-on-accent"
        >
          {t("carerApp.signOut")}
        </button>
      </div>
    </main>
  );
}
