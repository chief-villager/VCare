import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { SetPasswordForm } from "../../components/SetPasswordForm";
import { SignOutFirst } from "../../components/SignOutFirst";
import { useApi } from "../../lib/api";
import { emailedLinkSearch } from "../../lib/emailedLink";
import { problemOf } from "../../lib/problems";

/** Where an invitation email's link goes: a new member of staff chooses their own password. */
export const Route = createFileRoute("/_link/accept-invite")({
  validateSearch: emailedLinkSearch,
  component: AcceptInvite,
});

function AcceptInvite() {
  const { t } = useTranslation();
  const { client } = useApi();
  const navigate = useNavigate();
  const { email, token } = Route.useSearch();
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("acceptInvite.heading")}</h1>
      <SignOutFirst>
        <SetPasswordForm
          submitLabel={t("acceptInvite.submit")}
          save={(password) =>
            problemOf(client.POST("/api/auth/accept-invite", { body: { email, token, password } }))
          }
          onSaved={() => navigate({ to: "/sign-in", search: { notice: "invite-accepted" } })}
        />
      </SignOutFirst>
    </>
  );
}
