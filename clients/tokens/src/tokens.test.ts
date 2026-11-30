import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { contrast } from "./contrast.ts";
import { renderCss } from "./render.ts";
import { tokens, type TokenName } from "./tokens.ts";

const textPairs: [TokenName, TokenName][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["textMuted", "bg"],
  ["textMuted", "surface"],
  ["accent", "bg"],
  ["accent", "surface"],
  ["onAccent", "accent"],
  ["bannerFg", "bannerBg"],
  ["given", "givenBg"],
  ["due", "dueBg"],
  ["missed", "missedBg"],
  ["away", "awayBg"],
  ["inactive", "inactiveBg"],
];

describe("design tokens", () => {
  for (const theme of ["light", "dark"] as const)
    for (const [fg, bg] of textPairs)
      it(`${theme}: ${fg} on ${bg} reads at 4.5:1 or better`, () =>
        expect(contrast(tokens[theme][fg], tokens[theme][bg])).toBeGreaterThanOrEqual(4.5));

  for (const theme of ["light", "dark"] as const)
    it(`${theme}: control borders stand out at 3:1 or better`, () =>
      expect(contrast(tokens[theme].controlBorder, tokens[theme].surface)).toBeGreaterThanOrEqual(3));

  it("computes the WCAG ratio", () => expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 1));

  it("the committed CSS matches the tokens", async () =>
    expect(await readFile(new URL("../tokens.css", import.meta.url), "utf8")).toBe(renderCss(tokens)));
});

const specLight = {
  bg: "#F7F9FA",
  surface: "#FFFFFF",
  sunk: "#EEF2F4",
  text: "#14212B",
  textMuted: "#4A5A66",
  border: "#D5DDE3",
  controlBorder: "#6B7A86",
  accent: "#0B6E69",
  accentSoft: "#E2F1EF",
  onAccent: "#FFFFFF",
  given: "#1F7A3A",
  givenBg: "#E6F4EA",
  due: "#7A4F00",
  dueBg: "#FFF4D6",
  missed: "#B3261E",
  missedBg: "#FCE8E6",
  away: "#1D5FA8",
  awayBg: "#E3EEFA",
  inactive: "#5F6B73",
  inactiveBg: "#EEF1F3",
  bannerBg: "#B3261E",
  bannerFg: "#FFFFFF",
};
const specDark = {
  bg: "#0E161C",
  surface: "#15212A",
  sunk: "#1A2731",
  text: "#E6EDF2",
  textMuted: "#A3B1BC",
  border: "#2A3A46",
  controlBorder: "#7F8E99",
  accent: "#4FC1B9",
  accentSoft: "#143331",
  onAccent: "#0E161C",
  given: "#7DD69A",
  givenBg: "#12301C",
  due: "#F5C566",
  dueBg: "#3A2C08",
  missed: "#FF8A80",
  missedBg: "#3D1512",
  away: "#8DB8F2",
  awayBg: "#10263F",
  inactive: "#9AA7B0",
  inactiveBg: "#1C2830",
  bannerBg: "#8C1D18",
  bannerFg: "#FFFFFF",
};

describe("token values", () => {
  it("light values match the spec", () => expect(tokens.light).toEqual(specLight));
  it("dark values match the spec", () => expect(tokens.dark).toEqual(specDark));
});

describe("rendered CSS structure", () => {
  const css = renderCss(tokens);
  const declarations = (block: string) => [...block.matchAll(/--vc-[\w-]+: #[0-9A-F]{6};/g)].map((m) => m[0]);
  const rootLight = /^:root \{([^}]*)\}/m.exec(css)?.[1] ?? "";
  const media =
    /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{([^}]*)\}\s*\}/.exec(
      css,
    )?.[1] ?? "";
  const attr = /^:root\[data-theme="dark"\] \{([^}]*)\}/m.exec(css)?.[1] ?? "";

  it("puts light values on bare :root with color-scheme: light", () => {
    expect(rootLight).toContain("color-scheme: light;");
    expect(declarations(rootLight)).toHaveLength(22);
    expect(rootLight).toContain("--vc-bg: #F7F9FA;");
  });
  it('wraps :root:not([data-theme="light"]) in the dark media query', () => expect(media).not.toBe(""));
  it('has a :root[data-theme="dark"] block', () => expect(attr).not.toBe(""));
  it("sets color-scheme: dark in both dark blocks", () => {
    expect(media).toContain("color-scheme: dark;");
    expect(attr).toContain("color-scheme: dark;");
  });
  it("gives both dark blocks the same declarations", () => {
    expect(declarations(media)).toHaveLength(22);
    expect(declarations(media)).toEqual(declarations(attr));
    expect(declarations(media)).toContain("--vc-bg: #0E161C;");
  });
});
