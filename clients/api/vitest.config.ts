import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The lock tests replace navigator; put it back after each one.
    unstubGlobals: true,
  },
});
