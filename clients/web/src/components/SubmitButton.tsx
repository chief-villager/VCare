import type { ReactNode } from "react";

/**
 * A form's main button, which can't be pressed again while the form is saving. It says so with
 * `aria-disabled` and ignores the press, rather than being `disabled`, because a disabled button
 * drops keyboard focus to the page. Enter in a field presses it too, so that's ignored as well.
 */
export function SubmitButton({ saving, children }: { saving: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      aria-disabled={saving || undefined}
      onClick={(event) => {
        if (saving) event.preventDefault();
      }}
      className="rounded-md bg-accent px-4 py-2 font-semibold text-on-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
    >
      {children}
    </button>
  );
}
