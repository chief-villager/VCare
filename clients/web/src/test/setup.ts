import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import "../i18n";

// jsdom lays nothing out, so it can't scroll; the router scrolls to the top on each navigation.
window.scrollTo = () => undefined;

// A browser takes focus off a control that becomes disabled, and jsdom doesn't, so without this
// a test could find focus on a button that a keyboard user would have lost.
new MutationObserver((changes) => {
  for (const { target } of changes) {
    if (target === document.activeElement && target instanceof HTMLElement && target.matches(":disabled")) {
      target.blur();
    }
  }
}).observe(document, { subtree: true, attributes: true, attributeFilter: ["disabled"] });

/** Answers the app's API requests. A request no handler expects fails the test. */
export const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.useRealTimers();
  localStorage.clear();
});
afterAll(() => server.close());
