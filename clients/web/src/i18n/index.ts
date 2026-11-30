import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enGB from "./en-GB.json";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof enGB };
  }
}

// English (UK) only in v1. The strings are bundled, so they're ready before the first render.
void i18n.use(initReactI18next).init({
  lng: "en-GB",
  fallbackLng: "en-GB",
  resources: { "en-GB": { translation: enGB } },
  initAsync: false,
  // React escapes everything it renders.
  interpolation: { escapeValue: false },
});

export default i18n;
