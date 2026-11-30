import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

/** The pages for someone who isn't signed in. */
export const Route = createFileRoute("/_signedOut")({
  // This runs when a signed-in person opens one of these pages, and again whenever someone signs
  // in while one is open: on the sign-in page itself, or in another tab. Either way they go on
  // to where the sign-in page was taking them, so there's one place they can end up.
  beforeLoad: ({ context: { session }, location }) => {
    if (session.status === "signedIn") throw redirect({ href: afterSignIn(location.search) });
  },
  component: SignedOut,
});

/**
 * Where to go once signed in: the sign-in page's `redirect`, if it's a path in this app, and
 * the home page otherwise. Anything else, such as `https://evil.example/` or `//evil.example`,
 * could send the person to another site that looks like this one.
 */
function afterSignIn({ redirect }: { redirect?: unknown }): string {
  if (typeof redirect !== "string" || !isAppPath(redirect)) return "/";
  // The URL parser tidies a path, and "/.//evil.example" comes out as "//evil.example", so what
  // it gives back has to pass too.
  const url = new URL(redirect, window.location.origin);
  const path = url.pathname + url.search + url.hash;
  return isAppPath(path) ? path : "/";
}

/** Whether `path` starts with exactly one "/" and stays on this app's origin. */
function isAppPath(path: string): boolean {
  if (!path.startsWith("/") || /^\/[/\\]/.test(path)) return false;
  try {
    return new URL(path, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

function SignedOut() {
  return (
    <main id="main" className="mx-auto max-w-md p-8">
      <div className="space-y-6 rounded-lg border border-border bg-surface p-6">
        <Outlet />
      </div>
    </main>
  );
}
