import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../lib/session";

export const Route = createFileRoute("/_app/")({ component: Home });

const setUpSteps = [
  "home.inviteStaff",
  "home.admitResidents",
  "home.enterMedicines",
  "home.checkAgainstMar",
] as const;

function Home() {
  const { t } = useTranslation();
  const me = useMe();
  return (
    <div className="max-w-2xl space-y-6">
      <section className="rounded-lg border border-border bg-surface p-6">
        <h1 className="text-2xl font-semibold">{t("home.welcome", { firstName: me.firstName })}</h1>
        <p className="mt-2 text-text-muted">{t("home.intro")}</p>
      </section>
      <section aria-labelledby="set-up" className="rounded-lg border border-border bg-surface p-6">
        <h2 id="set-up" className="text-lg font-semibold">
          {t("home.checklistHeading")}
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-6">
          {setUpSteps.map((step) => (
            <li key={step}>{t(step)}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
