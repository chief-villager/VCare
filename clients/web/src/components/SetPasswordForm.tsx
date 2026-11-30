import { zodResolver } from "@hookform/resolvers/zod";
import type { ApiProblem } from "@vcare/api";
import { useState, type ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { messageForProblem } from "../lib/problems";
import { PasswordFields, passwordFieldsSchema } from "./PasswordFields";
import { ProblemMessage } from "./ProblemMessage";
import { SubmitButton } from "./SubmitButton";

interface SetPasswordFormProps {
  submitLabel: string;
  /** Sends the new password, and gives the API's problem if it was refused. */
  save: (password: string) => Promise<ApiProblem | null>;
  /** Moves on once it's saved. The button stays disabled until it has. */
  onSaved: () => Promise<void>;
  /** Anything to offer after the message for a problem, such as where to get a new link. */
  nextStep?: (problem: ApiProblem) => ReactNode;
}

/** Choosing a password from an emailed link: a reset, or accepting an invitation. */
export function SetPasswordForm({ submitLabel, save, onSaved, nextStep }: SetPasswordFormProps) {
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const form = useForm({
    resolver: zodResolver(passwordFieldsSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const submit = form.handleSubmit(async ({ password }) => {
    setProblem(null);
    const refused = await save(password);
    if (refused === null) {
      await onSaved();
    } else if (refused.code === "Auth.PasswordRejected") {
      // Identity's reasons, such as a rule this app doesn't check, belong with the password.
      form.setError("password", { type: "server", message: messageForProblem(refused) });
    } else {
      setProblem(refused);
    }
  });

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <PasswordFields />
        {problem !== null && (
          <ProblemMessage>
            <p>{messageForProblem(problem)}</p>
            {nextStep?.(problem)}
          </ProblemMessage>
        )}
        <SubmitButton saving={form.formState.isSubmitting}>{submitLabel}</SubmitButton>
      </form>
    </FormProvider>
  );
}
