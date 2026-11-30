import type { ReactNode } from "react";

/** A page that is one card: signing in, and the pages that emailed links open. */
export function CardPage({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="mx-auto max-w-md p-8">
      <div className="space-y-6 rounded-lg border border-border bg-surface p-6">{children}</div>
    </main>
  );
}
