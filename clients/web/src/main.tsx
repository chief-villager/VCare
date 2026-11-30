import { QueryClient } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./i18n";
import { createApi } from "./lib/api";
import { createAppRouter } from "./router";
import "./styles.css";

const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    <App api={createApi()} queryClient={new QueryClient()} router={createAppRouter()} />
  </StrictMode>,
);
