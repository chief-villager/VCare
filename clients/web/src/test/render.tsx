import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { App } from "../App";
import { createApi } from "../lib/api";
import { createAppRouter } from "../router";

// jsdom's fetch can't take a relative URL, so tests name the origin the handlers answer for.
const baseUrl = "http://localhost";

function build(path: string) {
  const api = createApi({ baseUrl });
  const queryClient = new QueryClient();
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  return { api, queryClient, router, ui: <App api={api} queryClient={queryClient} router={router} /> };
}

/** The whole app at `path`, with a fresh router, query client and session, to render as you like. */
export function app(path: string) {
  return build(path).ui;
}

/** Renders the whole app at `path`, with a fresh router, query client and session. */
export function renderApp(path: string) {
  const { api, queryClient, router, ui } = build(path);
  return { ...render(ui), router, queryClient, session: api.session };
}
