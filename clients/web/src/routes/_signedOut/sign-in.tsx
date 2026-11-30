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
import { ResendLinkForm } from "../../components/ResendLinkForm";
import { SubmitButton } from "../../components/SubmitButton";
import i18n from "../../i18n";
import { messageForProblem } from "../../lib/problems";
import { useSession } from "../../lib/session";

// What the page that sent the person here has just done.
const notices = {
  "password-reset": "signIn.passwordReset",
  "invite-accepted": "signIn.inviteAccepted",
} as const;

type SignInNotice = keyof typeof notices;

interface SignInSearch {
  /** Where to go once signed in, if it's a path in this app. */
  redirect?: string;
  notice?: SignInNotice;
}

const isNotice = (value: unknown): value is SignInNotice =>
  typeof value === "string" && Object.hasOwn(notices, value);

export const Route = createFileRoute("/_signedOut/sign-in")({
  validateSearch: (search: Record<string, unknown>): SignInSearch => {
    const valid: SignInSearch = {};
    if (typeof search.redirect === "string") valid.redirect = search.redirect;
    if (isNotice(search.notice)) valid.notice = search.notice;
    return valid;
  },
  component: SignIn,
});

const schema = z.object({
  userName: z
    .string()
    .trim()
    .min(1, { error: () => i18n.t("signIn.userNameRequired") }),
  password: z.string().min(1, { error: () => i18n.t("signIn.passwordRequired") }),
});

const link = "font-semibold text-accent underline underline-offset-2";

function SignIn() {
  const { t } = useTranslation();
  const { signIn } = useSession();
  const { notice } = Route.useSearch();
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { userName: "", password: "" } });

  // Once signed in, the signed-out pages' guard takes the person on to `redirect`.
  const submit = handleSubmit(async ({ userName, password }) => {
    setProblem(null);
    setProblem(await signIn(userName, password));
  });

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("signIn.heading")}</h1>
      {notice !== undefined && <Notice>{t(notices[notice])}</Notice>}
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <Field
          label={t("signIn.userName")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.userName?.message}
          {...register("userName")}
        />
        <Field
          label={t("signIn.password")}
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register("password")}
        />
        {problem !== null && <ProblemMessage>{messageForProblem(problem)}</ProblemMessage>}
        <SubmitButton saving={isSubmitting}>{t("signIn.submit")}</SubmitButton>
      </form>
      {problem?.code === "Auth.EmailNotConfirmed" && <ResendLinkForm />}
      <ul className="space-y-2">
        <li>
          <Link to="/forgot-password" className={link}>
            {t("signIn.forgotPassword")}
          </Link>
        </li>
        <li>
          {/* Not a <Link> yet: registering isn't one of the app's routes until it's built. */}
          <a href="/register" className={link}>
            {t("signIn.register")}
          </a>
        </li>
      </ul>
    </>
  );
}
