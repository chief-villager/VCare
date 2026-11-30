import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    // Not e2e/: those are Playwright's, against the real API.
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    // A zone far from the care home's, so no assertion can pass by using the device's zone.
    env: { TZ: "Pacific/Auckland" },
    setupFiles: ["./src/test/setup.ts"],
  },
});
