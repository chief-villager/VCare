import { CircleAlert } from "lucide-react";
import { useId, type ComponentProps } from "react";

interface FieldProps extends ComponentProps<"input"> {
  label: string;
  /** Said before anything is typed, such as the rules a password follows. */
  hint?: string;
  /** What's wrong with what was typed. */
  error?: string;
}

/** An input with its label, its hint and what's wrong with it, all read out with it. */
export function Field({ label, hint, error, ...input }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error !== undefined && errorId, hint !== undefined && hintId]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      {hint !== undefined && (
        <p id={hintId} className="text-sm text-text-muted">
          {hint}
        </p>
      )}
      <input
        id={id}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={describedBy || undefined}
        className="block w-full rounded-md border border-control-border bg-surface px-3 py-2 aria-[invalid=true]:border-missed"
        {...input}
      />
      {error !== undefined && (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-missed">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
