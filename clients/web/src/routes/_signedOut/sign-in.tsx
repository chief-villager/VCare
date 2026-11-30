import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

interface SignInSearch {
  /** Where to go once signed in. */
  redirect?: string;
}

export const Route = createFileRoute("/_signedOut/sign-in")({
  validateSearch: (search: Record<string, unknown>): SignInSearch =>
    typeof search.redirect === "string" ? { redirect: search.redirect } : {},
  component: SignIn,
});

function SignIn() {
  const { t } = useTranslation();
  return <h1 className="text-2xl font-semibold">{t("signIn.heading")}</h1>;
}
