import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Unavailable } from "./components/Unavailable";
import { ApiProvider, type Api } from "./lib/api";
import { SessionProvider, useSession } from "./lib/session";
import type { AppRouter } from "./router";

interface AppProps {
  api: Api;
  queryClient: QueryClient;
  router: AppRouter;
}

export function App({ api, queryClient, router }: AppProps) {
  return (
    <ApiProvider api={api}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <Routes router={router} />
        </SessionProvider>
      </QueryClientProvider>
    </ApiProvider>
  );
}

// The routes' guards decide by the session, so they wait until it's known.
function Routes({ router }: { router: AppRouter }) {
  const { t } = useTranslation();
  const session = useSession();
  if (session.status === "loading") {
    return (
      <main className="p-8">
        <p role="status" className="text-text-muted">
          {t("app.loading")}
        </p>
      </main>
    );
  }
  if (session.status === "unavailable") return <Unavailable onTryAgain={session.retry} />;
  if (session.status === "signOutOwed")
    return <Unavailable reason="signOutOwed" onTryAgain={session.retry} />;
  return <RouterProvider router={router} context={{ session }} />;
}
