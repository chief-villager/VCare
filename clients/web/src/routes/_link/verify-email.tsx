import { createFileRoute, Link } from "@tanstack/react-router";
import type { ApiProblem } from "@vcare/api";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "../../components/Notice";
import { ProblemMessage } from "../../components/ProblemMessage";
import { ResendLinkForm } from "../../components/ResendLinkForm";
import { useApi } from "../../lib/api";
import { emailedLinkSearch } from "../../lib/emailedLink";
import { messageForProblem, problemOf } from "../../lib/problems";

/** Where the email confirming an address goes. Opening it confirms the address, whoever is signed in. */
export const Route = createFileRoute("/_link/verify-email")({
  validateSearch: emailedLinkSearch,
  component: VerifyEmail,
});

function VerifyEmail() {
  const { t } = useTranslation();
  const { client } = useApi();
  const { email, token } = Route.useSearch();
  // Undefined while the API is confirming; then null, or why it couldn't.
  const [problem, setProblem] = useState<ApiProblem | null | undefined>(undefined);

  // Confirming changes the account, so it's asked for once, even when React mounts the page
  // twice, as it does in development.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void problemOf(client.GET("/api/auth/verify-email", { params: { query: { email, token } } })).then(
      setProblem,
    );
  }, [client, email, token]);

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("verifyEmail.heading")}</h1>
      {problem === undefined && (
        <p role="status" className="text-text-muted">
          {t("verifyEmail.confirming")}
        </p>
      )}
      {problem === null && (
        <>
          <Notice>{t("verifyEmail.confirmed")}</Notice>
          <Link to="/sign-in" className="block font-semibold text-accent underline underline-offset-2">
            {t("verifyEmail.signIn")}
          </Link>
        </>
      )}
      {problem !== undefined && problem !== null && (
        <>
          <ProblemMessage>{messageForProblem(problem)}</ProblemMessage>
          {problem.code === "Auth.InvalidVerificationLink" && <ResendLinkForm email={email} />}
        </>
      )}
    </>
  );
}
