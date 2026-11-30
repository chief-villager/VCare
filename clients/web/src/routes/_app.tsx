import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppFrame } from "../components/AppFrame";
import { isAdmin, useSession } from "../lib/session";

/** The signed-in office app, for admins. */
export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context: { session }, location }) => {
    if (session.me === null) throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    if (!isAdmin(session.me)) throw redirect({ to: "/carer-app" });
  },
  component: SignedIn,
});

function SignedIn() {
  const { me } = useSession();
  // Signed out a moment ago: the guard is about to send them to sign in.
  if (me === null) return null;
  return (
    <AppFrame me={me}>
      <Outlet />
    </AppFrame>
  );
}
