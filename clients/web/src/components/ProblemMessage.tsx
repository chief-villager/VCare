import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/** Why something couldn't be done, read out as soon as it appears. */
export function ProblemMessage({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-missed bg-missed-bg p-3 text-missed"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="space-y-1">{children}</div>
    </div>
  );
}
