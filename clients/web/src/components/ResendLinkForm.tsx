import { zodResolver } from "@hookform/resolvers/zod";
import type { ApiProblem } from "@vcare/api";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import i18n from "../i18n";
import { useApi } from "../lib/api";
import { messageForProblem, problemOf } from "../lib/problems";
import { Field } from "./Field";
import { Notice } from "./Notice";
import { ProblemMessage } from "./ProblemMessage";
import { SubmitButton } from "./SubmitButton";

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { error: () => i18n.t("email.required") }),
});

/** Sends the link that confirms an email address again. */
export function ResendLinkForm({ email = "" }: { email?: string }) {
  const { t } = useTranslation();
  const { client } = useApi();
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email } });

  const send = handleSubmit(async (values) => {
    setProblem(null);
    const refused = await problemOf(client.POST("/api/auth/verify-email/resend", { body: values }));
    // The same answer whether or not the address needs confirming, so nobody can find out whose it is.
    if (refused === null) setSent(true);
    else setProblem(refused);
  });

  if (sent) return <Notice>{t("resendLink.sent")}</Notice>;
  return (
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
      <SubmitButton saving={isSubmitting}>{t("resendLink.submit")}</SubmitButton>
    </form>
  );
}
