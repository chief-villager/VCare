import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ApiProblem } from "@vcare/api";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Field } from "../../components/Field";
import { Notice } from "../../components/Notice";
import { ProblemMessage } from "../../components/ProblemMessage";
import { SubmitButton } from "../../components/SubmitButton";
import i18n from "../../i18n";
import { useApi } from "../../lib/api";
import { messageForProblem, problemOf } from "../../lib/problems";

export const Route = createFileRoute("/_signedOut/forgot-password")({ component: ForgotPassword });

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { error: () => i18n.t("email.required") }),
});

function ForgotPassword() {
  const { t } = useTranslation();
  const { client } = useApi();
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  const send = handleSubmit(async (values) => {
    setProblem(null);
    const refused = await problemOf(client.POST("/api/auth/forgot-password", { body: values }));
    // The API gives the same answer whether or not an account uses the address, and so does this.
    if (refused === null) setSent(true);
    else setProblem(refused);
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("forgotPassword.heading")}</h1>
      {sent ? (
        <Notice>{t("forgotPassword.sent")}</Notice>
      ) : (
        <form noValidate onSubmit={(event) => void send(event)} className="space-y-4">
          <Field
            label={t("email.label")}
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          {problem !== null && (
            // It sends an email, which the API allows 10 of in 15 minutes.
            <ProblemMessage>
              {messageForProblem(problem, { tooManyRequests: "problems.tooManyLinks" })}
            </ProblemMessage>
          )}
          <SubmitButton saving={isSubmitting}>{t("forgotPassword.submit")}</SubmitButton>
        </form>
      )}
      <Link to="/sign-in" className="block font-semibold text-accent underline underline-offset-2">
        {t("forgotPassword.backToSignIn")}
      </Link>
    </>
  );
}
