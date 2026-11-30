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
