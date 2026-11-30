import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A zone far from the care home, so no assertion can pass by using the device's zone.
    env: { TZ: "Pacific/Auckland" },
  },
});
