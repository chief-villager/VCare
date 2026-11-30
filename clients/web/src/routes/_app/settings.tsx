import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/_app/settings")({ component: Settings });

function Settings() {
  const { t } = useTranslation();
  return <h1 className="text-2xl font-semibold">{t("settings.heading")}</h1>;
}
