import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "./api";
import { useSession } from "./session";

// How often, at most, a tab in use tells the others so.
const tellOtherTabsEveryMs = 30_000;

interface IdleOptions {
  /** How long without activity before the warning shows. */
  warnAfterMs: number;
  /** How long without activity before this tab signs out. */
  signOutAfterMs: number;
}

/**
 * Signs out after a spell without activity in any tab of the app, because office computers are
 * shared. A pointer press, a key press or coming back to a tab counts as activity and starts the
 * spell again, in every tab. Gives whether to show the warning, and `stay`, which also counts.
 */
export function useIdleSignOut({ warnAfterMs, signOutAfterMs }: IdleOptions) {
  const { signOut } = useSession();
  const { tabs } = useApi();
  const [warning, setWarning] = useState(false);
  const restartSpell = useRef<() => void>(() => undefined);

  useEffect(() => {
    let lastActive = Date.now();
    let lastTold = -Infinity;
    let warnTimer: ReturnType<typeof setTimeout> | undefined;
    let signOutTimer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      clearTimeout(warnTimer);
      clearTimeout(signOutTimer);
      warnTimer = setTimeout(() => setWarning(true), warnAfterMs);
      signOutTimer = setTimeout(() => void signOut(), signOutAfterMs);
    };
    const restart = () => {
      lastActive = Date.now();
      setWarning(false);
      schedule();
    };
    const active = () => {
      // A computer that slept may not have run the timers: if the time is already up, it's up.
      if (Date.now() - lastActive >= signOutAfterMs) {
        void signOut();
        return;
      }
      restart();
      if (Date.now() - lastTold >= tellOtherTabsEveryMs) {
        lastTold = Date.now();
        tabs.post({ type: "active" });
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") active();
    };

    restartSpell.current = active;
    schedule();
    const stopHearing = tabs.listen((message) => {
      if (message.type === "active") restart();
    });
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopHearing();
      clearTimeout(warnTimer);
      clearTimeout(signOutTimer);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [warnAfterMs, signOutAfterMs, signOut, tabs]);

  const stay = useCallback(() => restartSpell.current(), []);
  return { warning, stay };
}
