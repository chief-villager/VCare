// Run with `node --experimental-strip-types` (Node 22.15 needs the flag to import .ts).
import { writeFile } from "node:fs/promises";
import { renderCss } from "../src/render.ts";
import { tokens } from "../src/tokens.ts";

await writeFile(new URL("../tokens.css", import.meta.url), renderCss(tokens));
