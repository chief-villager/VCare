import type { Theme, TokenName } from "./tokens.ts";

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function declarations(theme: Theme, indent: string): string {
  return (Object.keys(theme) as TokenName[])
    .map((name) => `${indent}--vc-${kebab(name)}: ${theme[name]};\n`)
    .join("");
}

/** The CSS custom properties for both themes. The build writes this to `tokens.css`. */
export function renderCss(tokens: { light: Theme; dark: Theme }): string {
  return (
    `/* Generated from src/tokens.ts by \`pnpm build\`. Do not edit by hand. */\n` +
    `:root {\n  color-scheme: light;\n${declarations(tokens.light, "  ")}}\n\n` +
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n    color-scheme: dark;\n${declarations(tokens.dark, "    ")}  }\n}\n\n` +
    `:root[data-theme="dark"] {\n  color-scheme: dark;\n${declarations(tokens.dark, "  ")}}\n`
  );
}
