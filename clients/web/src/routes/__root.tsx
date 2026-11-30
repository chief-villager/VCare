import { createRootRouteWithContext, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { IdleWarning } from "../components/IdleWarning";
import { useIdleSignOut } from "../lib/idle";
import { useSession, type Session } from "../lib/session";

export interface RouterContext {
  session: Session;
}

// What the guards decide by: whether anyone is signed in, who, and in what role.
const guardKey = ({ status, me }: Session) => `${status} ${me?.staffId ?? ""} ${me?.role ?? ""}`;

export const Route = createRootRouteWithContext<RouterContext>()({
  // Every load runs this, so it records which session the guards below it last ran for.
  beforeLoad: ({ context }) => ({ guardedFor: guardKey(context.session) }),
  component: Root,
});

function Root() {
  const session = useSession();
  const { guardedFor } = Route.useRouteContext();
  const router = useRouter();

  // The guards run as a page loads. When the session has changed since (someone signed in or
  // out, here or in another tab; it ended by itself; or it's someone else's, or another role),
  // run them again so the page still suits whoever is here.
  const current = guardKey(session);
  useEffect(() => {
    if (guardedFor !== current) void router.invalidate();
  }, [router, guardedFor, current]);

  return (
    <>
      <Outlet />
      {session.status === "signedIn" && <IdleSignOut />}
    </>
  );
}

// Office computers are shared, so whoever is signed in, on whichever page, is signed out after
// 30 minutes without use in any tab.
function IdleSignOut() {
  const idle = useIdleSignOut({ warnAfterMs: 29 * 60_000, signOutAfterMs: 30 * 60_000 });
  return <IdleWarning open={idle.warning} onStay={idle.stay} />;
}
