import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

/** The pages for someone who isn't signed in. */
export const Route = createFileRoute("/_signedOut")({
  beforeLoad: ({ context: { session } }) => {
    if (session.status === "signedIn") throw redirect({ to: "/" });
  },
  component: SignedOut,
});

function SignedOut() {
  return (
    <main id="main" className="mx-auto max-w-md p-8">
      <Outlet />
    </main>
  );
}
