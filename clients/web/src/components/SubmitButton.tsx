import type { ReactNode } from "react";

/** A form's main button, which can't be pressed again while the form is saving. */
export function SubmitButton({ saving, children }: { saving: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={saving}
      className="rounded-md bg-accent px-4 py-2 font-semibold text-on-accent disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
    </button>
  );
}
