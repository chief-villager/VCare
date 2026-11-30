import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import "../i18n";

// jsdom lays nothing out, so it can't scroll; the router scrolls to the top on each navigation.
window.scrollTo = () => undefined;

/** Answers the app's API requests. A request no handler expects fails the test. */
export const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());
