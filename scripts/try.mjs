// Links the @plandl/core built in a checkout of plandl/plandl, to draw a language change before it is released:
//   npm run try -- ../plandl     (after npm run build there; a rebuild there shows here at once)
//   npm install                  (back to the released one)
import { existsSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const core = resolve(process.argv[2] ?? "../plandl", "modules/core");
if (!existsSync(join(core, "dist/index.js"))) {
  console.error(`${core} is not a built @plandl/core. Usage: npm run try -- <folder of plandl/plandl>, after npm run build there`);
  process.exit(1);
}
const installed = resolve(import.meta.dirname, "../node_modules/@plandl/core");
rmSync(installed, { recursive: true, force: true });
symlinkSync(core, installed, "junction");
console.log(`@plandl/core is now ${core} (${JSON.parse(readFileSync(join(core, "package.json"), "utf8")).version}); npm install brings the released one back`);
