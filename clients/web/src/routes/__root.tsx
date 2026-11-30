import { createRootRouteWithContext, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { IdleWarning } from "../components/IdleWarning";
import { useIdleSignOut } from "../lib/idle";
import { useSession, type Session } from "../lib/session";

export interface RouterContext {
  session: Session;
}

export const Route = createRootRouteWithContext<RouterContext>()({ component: Root });

function Root() {
  const { status } = useSession();
  const router = useRouter();

  // The guards run as a page loads. When someone signs in or out on this page, or the session
  // ends by itself, run them again so the page they're on still suits them.
  const guardedFor = useRef(status);
  useEffect(() => {
    if (guardedFor.current === status) return;
    guardedFor.current = status;
    void router.invalidate();
  }, [router, status]);

  return (
    <>
      <Outlet />
      {status === "signedIn" && <IdleSignOut />}
    </>
  );
}

// Office computers are shared, so whoever is signed in, on whichever page, is signed out after
// 30 minutes without use.
function IdleSignOut() {
  const idle = useIdleSignOut({ warnAfterMs: 29 * 60_000, signOutAfterMs: 30 * 60_000 });
  return <IdleWarning open={idle.warning} onStay={idle.stay} />;
}
