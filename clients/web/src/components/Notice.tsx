import { CircleCheck } from "lucide-react";
import type { ReactNode } from "react";

/** Something done, or the next thing to do, read out politely. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-md border border-given bg-given-bg p-3 text-given"
    >
      <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="space-y-1">{children}</div>
    </div>
  );
}
