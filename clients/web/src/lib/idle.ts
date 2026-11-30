import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "./session";

interface IdleOptions {
  /** How long without activity before the warning shows. */
  warnAfterMs: number;
  /** How long without activity before this tab signs out. */
  signOutAfterMs: number;
}

/**
 * Signs this tab out after a spell without activity, because office computers are shared. A
 * pointer press, a key press or coming back to the tab counts as activity and starts the spell
 * again. Gives whether to show the warning, and `stay`, which also starts it again.
 */
export function useIdleSignOut({ warnAfterMs, signOutAfterMs }: IdleOptions) {
  const { signOut } = useSession();
  const [warning, setWarning] = useState(false);
  const restart = useRef<() => void>(() => undefined);

  useEffect(() => {
    let lastActive = Date.now();
    let warnTimer: ReturnType<typeof setTimeout> | undefined;
    let signOutTimer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      clearTimeout(warnTimer);
      clearTimeout(signOutTimer);
      warnTimer = setTimeout(() => setWarning(true), warnAfterMs);
      signOutTimer = setTimeout(() => void signOut(), signOutAfterMs);
    };
    const active = () => {
      // A computer that slept may not have run the timers: if the time is already up, it's up.
      if (Date.now() - lastActive >= signOutAfterMs) {
        void signOut();
        return;
      }
      lastActive = Date.now();
      setWarning(false);
      schedule();
    };
    const visible = () => {
      if (document.visibilityState === "visible") active();
    };

    restart.current = active;
    schedule();
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(warnTimer);
      clearTimeout(signOutTimer);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [warnAfterMs, signOutAfterMs, signOut]);

  const stay = useCallback(() => restart.current(), []);
  return { warning, stay };
}
