import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import i18n from "../i18n";
import { Field } from "./Field";

const breaksRules = () => i18n.t("passwordFields.rules");

/**
 * A new password and its confirmation. The rules are Identity's defaults, where a symbol is
 * anything but an ASCII letter or digit. They're checked here to save a round trip; the API
 * decides, and says why when it refuses one.
 */
export const passwordFieldsSchema = z
  .object({
    password: z
      .string()
      .min(6, { error: breaksRules })
      .regex(/[A-Z]/, { error: breaksRules })
      .regex(/[a-z]/, { error: breaksRules })
      .regex(/[0-9]/, { error: breaksRules })
      .regex(/[^A-Za-z0-9]/, { error: breaksRules }),
    confirmPassword: z.string(),
  })
  .refine(({ password, confirmPassword }) => password === confirmPassword, {
    path: ["confirmPassword"],
    error: () => i18n.t("passwordFields.mismatch"),
  });

export type PasswordValues = z.infer<typeof passwordFieldsSchema>;

/** For a form that uses `passwordFieldsSchema`, inside its `FormProvider`. */
export function PasswordFields() {
  const { t } = useTranslation();
  const {
    register,
    formState: { errors },
  } = useFormContext<PasswordValues>();
  return (
    <>
      <Field
        label={t("passwordFields.password")}
        hint={t("passwordFields.hint")}
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
        {...register("password")}
      />
      <Field
        label={t("passwordFields.confirm")}
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        {...register("confirmPassword")}
      />
    </>
  );
}
