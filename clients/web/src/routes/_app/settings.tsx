import * as Dialog from "@radix-ui/react-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toProblem, type ApiProblem, type components } from "@vcare/api";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Field } from "../../components/Field";
import { Notice } from "../../components/Notice";
import { ProblemMessage } from "../../components/ProblemMessage";
import { SubmitButton } from "../../components/SubmitButton";
import { TimeZoneField } from "../../components/TimeZoneField";
import i18n from "../../i18n";
import { useApi } from "../../lib/api";
import { messageForProblem, problemOf } from "../../lib/problems";
import { meQueryKey } from "../../lib/session";

export const Route = createFileRoute("/_app/settings")({ component: Settings });

type CareHome = components["schemas"]["CareHomeResponse"];
type Update = Partial<Pick<CareHome, "name" | "address" | "email" | "timeZoneId">>;

const careHomeQueryKey = ["careHome"] as const;

const required = (key: "register.nameRequired" | "register.addressRequired" | "email.required") =>
  z
    .string()
    .trim()
    .min(1, { error: () => i18n.t(key) });

const schema = z.object({
  name: required("register.nameRequired"),
  address: required("register.addressRequired"),
  email: required("email.required").pipe(z.email({ error: () => i18n.t("register.emailInvalid") })),
  timeZoneId: z.string().min(1, { error: () => i18n.t("timeZone.required") }),
});
type Values = z.input<typeof schema>;

/** The home couldn't be loaded, and why. */
class LoadFailed extends Error {
  constructor(readonly problem: ApiProblem) {
    super(`Loading the care home failed with status ${problem.status}`);
  }
}

function Settings() {
  const { t } = useTranslation();
  const { client } = useApi();
  const home = useQuery({
    queryKey: careHomeQueryKey,
    queryFn: async () => {
      const { data, response, error } = await client.GET("/api/carehome/me");
      if (data !== undefined) return data;
      throw new LoadFailed(toProblem(response.status, error));
    },
    retry: false,
  });

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">{t("settings.heading")}</h1>
      {home.data !== undefined ? (
        <SettingsForm careHome={home.data} />
      ) : home.isError ? (
        <ProblemMessage>
          {messageForProblem(home.error instanceof LoadFailed ? home.error.problem : toProblem(0, null))}
        </ProblemMessage>
      ) : (
        <p role="status">{t("settings.loading")}</p>
      )}
    </div>
  );
}

function SettingsForm({ careHome }: { careHome: CareHome }) {
  const { t } = useTranslation();
  const { client } = useApi();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Only while the request is out, so the button stays enabled behind the dialog on "Keep".
  const [saving, setSaving] = useState(false);
  // What the person asked for, held while they confirm the new clock.
  const [pending, setPending] = useState<Update | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: careHome });
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors },
  } = form;

  // After a save that began in the dialog, the button it came from is enabled again: focus it.
  const refocus = useRef(false);
  useEffect(() => {
    if (saving || !refocus.current) return;
    refocus.current = false;
    if (form.getFieldState("timeZoneId").error === undefined) {
      formRef.current?.querySelector<HTMLElement>("button[type=submit]")?.focus();
    }
  }, [saving, form]);

  async function save(changes: Update) {
    setProblem(null);
    setSaved(false);
    setSaving(true);
    const refused = await problemOf(
      // The API leaves out fields that are omitted, though its generated type asks for all of them.
      // An explicit null leaves a field as it is.
      client.PUT("/api/carehome/me", {
        body: {
          name: changes.name ?? null,
          address: changes.address ?? null,
          email: changes.email ?? null,
          timeZoneId: changes.timeZoneId,
        },
      }),
    );
    setSaving(false);
    if (refused === null) {
      const next = { ...careHome, ...changes };
      queryClient.setQueryData(careHomeQueryKey, next);
      void queryClient.invalidateQueries({ queryKey: careHomeQueryKey });
      void queryClient.invalidateQueries({ queryKey: meQueryKey });
      reset(next);
      setSaved(true);
    } else if (refused.code === "CareHomes.InvalidTimeZone") {
      setError("timeZoneId", { type: "server", message: messageForProblem(refused) }, { shouldFocus: true });
    } else {
      setProblem(messageForProblem(refused));
    }
  }

  const submit = handleSubmit(async (values) => {
    const changes: Update = {};
    for (const key of ["name", "address", "email", "timeZoneId"] as const) {
      const value = key === "timeZoneId" ? values[key] : values[key].trim();
      if (value !== careHome[key]) changes[key] = value;
    }
    if (Object.keys(changes).length === 0) return;
    if (changes.timeZoneId !== undefined) {
      setPending(changes);
      return;
    }
    await save(changes);
  });

  const newZone = pending?.timeZoneId ?? "";

  return (
    <>
      <form ref={formRef} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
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
        {problem !== null && <ProblemMessage>{problem}</ProblemMessage>}
        <SubmitButton saving={saving}>{t("settings.save")}</SubmitButton>
        {saved && <Notice>{t("settings.saved")}</Notice>}
      </form>

      <Dialog.Root
        open={pending !== null}
        onOpenChange={(open) => {
          // Closing it any other way than "Change the clock" keeps the clock, as "Keep" does.
          if (!open) {
            setPending(null);
            setValue("timeZoneId", careHome.timeZoneId);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-text/40" />
          <Dialog.Content
            // The dialog has no trigger to give focus back to, so it goes back to the button
            // pressed. While a save is out the button is disabled, so the effect above does it.
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!refocus.current)
                formRef.current?.querySelector<HTMLElement>("button[type=submit]")?.focus();
            }}
            className="fixed top-1/2 left-1/2 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-surface p-6 text-text shadow-lg"
          >
            <Dialog.Title className="text-xl font-semibold">
              {t("settings.clockTitle", { zone: newZone })}
            </Dialog.Title>
            <Dialog.Description className="mt-2">{t("settings.clockBody")}</Dialog.Description>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  const changes = pending;
                  setPending(null);
                  if (changes !== null) {
                    refocus.current = true;
                    void save(changes);
                  }
                }}
                className="rounded-md bg-accent px-4 py-2 font-semibold text-on-accent"
              >
                {t("settings.clockChange")}
              </button>
              <Dialog.Close className="rounded-md border border-control-border px-4 py-2 font-semibold">
                {t("settings.clockKeep", { zone: careHome.timeZoneId })}
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
