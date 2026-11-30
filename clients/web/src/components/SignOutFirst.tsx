import { CircleUser } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../lib/session";

/**
 * What an emailed link asks of the person it was sent to, such as choosing a password. While
 * someone else is signed in on this computer, it asks them to sign out first, and stays on the
 * same link.
 */
export function SignOutFirst({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { me, signOut } = useSession();
  const content = useRef<HTMLDivElement>(null);
  const [signingOut, setSigningOut] = useState(false);

  // Signing out takes away the button that had focus, so focus goes to the first field instead.
  useEffect(() => {
    if (me === null && signingOut) content.current?.querySelector<HTMLElement>("input")?.focus();
  }, [me, signingOut]);

  if (me === null) return <div ref={content}>{children}</div>;
  return (
    <div className="space-y-4 rounded-md border border-due bg-due-bg p-3 text-due">
      <p className="flex items-start gap-2">
        <CircleUser aria-hidden className="mt-0.5 size-5 shrink-0" />
        {t("emailedLink.signedInAs", { name: `${me.firstName} ${me.lastName}` })}
      </p>
      <button
        type="button"
        onClick={() => {
          setSigningOut(true);
          void signOut();
        }}
        className="rounded-md bg-accent px-4 py-2 font-semibold text-on-accent"
      >
        {t("emailedLink.signOut")}
      </button>
    </div>
  );
}
