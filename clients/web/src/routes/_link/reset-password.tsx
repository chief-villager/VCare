import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { SetPasswordForm } from "../../components/SetPasswordForm";
import { SignOutFirst } from "../../components/SignOutFirst";
import { useApi } from "../../lib/api";
import { emailedLinkSearch } from "../../lib/emailedLink";
import { problemOf } from "../../lib/problems";

/** Where the password reset email's link goes. */
export const Route = createFileRoute("/_link/reset-password")({
  validateSearch: emailedLinkSearch,
  component: ResetPassword,
});

function ResetPassword() {
  const { t } = useTranslation();
  const { client } = useApi();
  const navigate = useNavigate();
  const { email, token } = Route.useSearch();
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("resetPassword.heading")}</h1>
      <SignOutFirst>
        <SetPasswordForm
          submitLabel={t("resetPassword.submit")}
          save={(password) =>
            problemOf(client.POST("/api/auth/Reset_password", { body: { email, token, password } }))
          }
          onSaved={() => navigate({ to: "/sign-in", search: { notice: "password-reset" } })}
          nextStep={(problem) =>
            problem.code === "Auth.InvalidResetLink" && (
              <Link to="/forgot-password" className="font-semibold underline underline-offset-2">
                {t("resetPassword.newLink")}
              </Link>
            )
          }
        />
      </SignOutFirst>
    </>
  );
}
