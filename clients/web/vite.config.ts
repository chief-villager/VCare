import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the API runs on its own port; the dev server passes these paths on to it, so
// the browser still sees one origin, as it does when the API serves the built app.
const apiOrigin = process.env.VITE_API_ORIGIN ?? "https://localhost:7443";
const toApi = { target: apiOrigin, secure: false };

export default defineConfig({
  plugins: [
    // Before react(): it writes src/routeTree.gen.ts from src/routes and splits each route's code.
    // A page's tests sit beside it, and aren't pages.
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      quoteStyle: "double",
      semicolons: true,
      routeFileIgnorePattern: "\\.test\\.tsx?$",
    }),
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: { "/api": toApi, "/health": toApi },
  },
});
