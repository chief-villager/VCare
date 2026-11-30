import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";
import { CircleAlert } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Field } from "../../components/Field";
import { Notice } from "../../components/Notice";
import { PasswordFields, passwordFieldsSchema } from "../../components/PasswordFields";
import { ProblemMessage } from "../../components/ProblemMessage";
import { SubmitButton } from "../../components/SubmitButton";
import { TimeZoneField } from "../../components/TimeZoneField";
import i18n from "../../i18n";
import { useApi } from "../../lib/api";
import { messageForProblem, problemOf } from "../../lib/problems";

export const Route = createFileRoute("/_signedOut/register")({ component: Register });

const required = (key: ParseKeys) =>
  z
    .string()
    .trim()
    .min(1, { error: () => i18n.t(key) });

const email = () =>
  required("email.required").pipe(z.email({ error: () => i18n.t("register.emailInvalid") }));

const homeSchema = z.object({
  name: required("register.nameRequired"),
  address: required("register.addressRequired"),
  email: email(),
  timeZoneId: z.string().min(1, { error: () => i18n.t("timeZone.required") }),
  timeZoneChecked: z.boolean().refine((checked) => checked, {
    error: () => i18n.t("register.timeZoneUnconfirmed"),
  }),
});

const adminSchema = z.object({
  firstName: required("register.firstNameRequired"),
  lastName: required("register.lastNameRequired"),
  adminEmail: email(),
  phoneNumber: required("register.phoneRequired"),
  adminAddress: required("register.addressRequired"),
  userName: required("register.userNameRequired"),
});

// The password rules come from `PasswordFields`, whose schema also checks the confirmation.
const schema = z.intersection(homeSchema.extend(adminSchema.shape), passwordFieldsSchema);
type Values = z.input<typeof schema>;

const homeFields = ["name", "address", "email", "timeZoneId", "timeZoneChecked"] as const;

function Register() {
  const { t } = useTranslation();
  const { client } = useApi();
  const checkId = useId();
  const [step, setStep] = useState<1 | 2>(1);
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      address: "",
      email: "",
      timeZoneId: "Europe/London",
      timeZoneChecked: false,
      firstName: "",
      lastName: "",
      adminEmail: "",
      phoneNumber: "",
      adminAddress: "",
      userName: "",
      password: "",
      confirmPassword: "",
    },
  });
  const {
    register,
    control,
    handleSubmit,
    trigger,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = form;

  // Pressing Continue or Back removes the button that had focus, so focus moves to the new
  // step's first field. It stays put when the page first opens.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Returning for a refused time zone lands on the field that says what's wrong.
    setFocus(step === 2 ? "firstName" : form.getFieldState("timeZoneId").error ? "timeZoneId" : "name");
  }, [step, setFocus, form]);

  // Only the home's fields are checked on the way to step 2.
  const next = async () => {
    if (await trigger(homeFields)) setStep(2);
  };

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const refused = await problemOf(
      client.POST("/api/carehome", {
        body: {
          careHome: {
            name: values.name,
            address: values.address,
            email: values.email,
            timeZoneId: values.timeZoneId,
          },
          admin: {
            firstName: values.firstName,
            lastName: values.lastName,
            email: values.adminEmail,
            phoneNumber: values.phoneNumber,
            address: values.adminAddress,
            userName: values.userName,
            password: values.password,
          },
        },
      }),
    );
    if (refused === null) {
      setSentTo(values.adminEmail);
      return;
    }
    const message = messageForProblem(refused, { tooManyRequests: "problems.tooManyRegistrations" });
    switch (refused.code) {
      case "CareHomes.InvalidTimeZone":
        setStep(1);
        setError("timeZoneId", { type: "server", message });
        break;
      case "Auth.EmailRegistered":
        setError("adminEmail", { type: "server", message });
        break;
      case "Auth.UsernameTaken":
        setError("userName", { type: "server", message });
        break;
      case "Auth.PasswordRejected":
      case "Staffs.PasswordRequired":
        setError("password", { type: "server", message });
        break;
      default:
        setProblem(message);
    }
  });

  if (sentTo !== null) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{t("register.checkEmailHeading")}</h1>
        <Notice>{t("register.checkEmail", { email: sentTo })}</Notice>
        <Link to="/sign-in" className="block font-semibold text-accent underline underline-offset-2">
          {t("register.signIn")}
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("register.heading")}</h1>
      <p role="status" className="text-text-muted">
        {step === 1 ? t("register.step1") : t("register.step2")}
      </p>
      <FormProvider {...form}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void (step === 1 ? next() : submit(event));
          }}
          className="space-y-4"
        >
          {step === 1 ? (
            <Fragment key="home">
              <Field
                label={t("register.careHomeName")}
                autoComplete="organization"
                error={errors.name?.message}
                {...register("name")}
              />
              <Field
                label={t("register.address")}
                autoComplete="street-address"
                error={errors.address?.message}
                {...register("address")}
              />
              <Field
                label={t("email.label")}
                type="email"
                autoComplete="off"
                error={errors.email?.message}
                {...register("email")}
              />
              <Controller
                control={control}
                name="timeZoneId"
                render={({ field, fieldState }) => (
                  <TimeZoneField
                    ref={field.ref}
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    label={t("timeZone.label")}
                    error={fieldState.error?.message}
                  />
                )}
              />
              <div className="space-y-1">
                <div className="flex items-start gap-2">
                  <input
                    id={checkId}
                    type="checkbox"
                    aria-invalid={errors.timeZoneChecked !== undefined || undefined}
                    aria-describedby={errors.timeZoneChecked === undefined ? undefined : `${checkId}-error`}
                    className="mt-1.5 size-4"
                    {...register("timeZoneChecked")}
                  />
                  <label htmlFor={checkId}>{t("register.timeZoneConfirm")}</label>
                </div>
                {errors.timeZoneChecked !== undefined && (
                  <p id={`${checkId}-error`} role="alert" className="flex items-start gap-1.5 text-missed">
                    <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {errors.timeZoneChecked.message}
                  </p>
                )}
              </div>
              <SubmitButton saving={false}>{t("register.continue")}</SubmitButton>
            </Fragment>
          ) : (
            <Fragment key="admin">
              <Field
                label={t("register.firstName")}
                autoComplete="given-name"
                error={errors.firstName?.message}
                {...register("firstName")}
              />
              <Field
                label={t("register.lastName")}
                autoComplete="family-name"
                error={errors.lastName?.message}
                {...register("lastName")}
              />
              <Field
                label={t("email.label")}
                type="email"
                autoComplete="email"
                error={errors.adminEmail?.message}
                {...register("adminEmail")}
              />
              <Field
                label={t("register.phone")}
                type="tel"
                autoComplete="tel"
                error={errors.phoneNumber?.message}
                {...register("phoneNumber")}
              />
              <Field
                label={t("register.address")}
                autoComplete="street-address"
                error={errors.adminAddress?.message}
                {...register("adminAddress")}
              />
              <Field
                label={t("register.userName")}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                error={errors.userName?.message}
                {...register("userName")}
              />
              <PasswordFields />
              {problem !== null && <ProblemMessage>{problem}</ProblemMessage>}
              <div className="flex items-center gap-4">
                <SubmitButton saving={isSubmitting}>{t("register.submit")}</SubmitButton>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="font-semibold text-accent underline underline-offset-2"
                >
                  {t("register.back")}
                </button>
              </div>
            </Fragment>
          )}
        </form>
      </FormProvider>
      <Link to="/sign-in" className="block font-semibold text-accent underline underline-offset-2">
        {t("forgotPassword.backToSignIn")}
      </Link>
    </>
  );
}
