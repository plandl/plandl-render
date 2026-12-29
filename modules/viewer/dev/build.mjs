// Builds a page to try the viewer on: node modules/viewer/dev/build.mjs (after npm run build), then open
// modules/viewer/dev/out/index.html in a browser (a file: URL works: nothing is fetched). It has every plan of
// test/plans, or of the folders given instead, with the plans a plot's buildings name found by hash in the folders inside
// them. The viewer is the one a page gets from its script tag. ?plan=<name>&view=<a view link's query>&style=<style>
// opens it on one, &lang=<de> in a language, and ?two shows two viewers.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashOf } from "plandl/node";
import { LANGUAGES } from "../../../scripts/build-viewer.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const out = join(here, "out");
mkdirSync(out, { recursive: true });

const plans = {};
const placed = {};
const isPlan = (name) => name.endsWith(".plandl.json");
for (const folder of process.argv.length > 2 ? process.argv.slice(2) : [join(root, "test/plans")]) {
  for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isFile() && isPlan(entry.name)) plans[entry.name.replace(/\.plandl\.json$/, "")] = readFileSync(join(folder, entry.name), "utf8");
    if (!entry.isDirectory()) continue;
    for (const name of readdirSync(join(folder, entry.name)).filter(isPlan)) {
      const source = readFileSync(join(folder, entry.name, name), "utf8");
      placed[hashOf(source)] = { source, origin: name };
    }
  }
}
for (const file of ["plandl-viewer.js", "plandl-3d.js", "viewer.css", ...LANGUAGES.map((code) => `plandl-lang-${code}.js`)]) copyFileSync(join(root, "modules/viewer/dist", file), join(out, file));
writeFileSync(join(out, "plans.js"), `window.PLANS = ${JSON.stringify({ plans, placed }).replace(/</g, "\\u003c")};\n`);
copyFileSync(join(here, "index.html"), join(out, "index.html"));
console.log(`Open file://${join(out, "index.html")}`);
