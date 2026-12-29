// Checks the npm packages as someone outside this repo gets them: packs @plandl/svg, @plandl/3d and @plandl/viewer (or
// takes the tarballs in --from <folder>), installs them into an empty temporary project with three and, from npm,
// @plandl/core, and then
//   - imports every Node entry point and draws and models an example plan through the stable APIs;
//   - bundles every browser entry point with esbuild, as an app would;
//   - typechecks a TypeScript file that uses the stable APIs against the published .d.ts files.
// It needs the network (or npm's cache). Run `npm run build` first; npm run packages:check does.
//   node scripts/check-packages.mjs [--from release/1.0.0] [--keep]
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { PACKAGES } from "./packages.mjs";

const root = resolve(import.meta.dirname, "..");

const args = process.argv.slice(2);
const from = args.includes("--from") ? resolve(args[args.indexOf("--from") + 1]) : undefined;
const keep = args.includes("--keep");
const run = (command, commandArgs, options = {}) => execFileSync(command, commandArgs, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options });

const project = mkdtempSync(join(tmpdir(), "plandl-packages-"));
try {
  // The tarballs: given, or packed now from the built workspaces.
  let tarballs;
  if (from) {
    tarballs = readdirSync(from).filter((file) => file.endsWith(".tgz")).map((file) => join(from, file));
  } else {
    const packed = join(project, "tarballs");
    mkdirSync(packed);
    tarballs = PACKAGES.map(({ dir }) => join(packed, run("npm", ["pack", "--silent", "--pack-destination", packed], { cwd: join(root, dir) }).trim().split("\n").pop()));
  }
  if (tarballs.length !== PACKAGES.length) throw new Error(`expected ${PACKAGES.length} tarballs, found ${tarballs.length}`);

  // Nothing private in a tarball: only dist, src, fonts, style (the viewer's CSS), README, LICENSE and package.json.
  for (const tarball of tarballs) {
    const files = run("tar", ["-tzf", tarball]).trim().split("\n");
    const stray = files.filter((file) => !/^package\/(dist|src|fonts|style)\/|^package\/(package\.json|README\.md|LICENSE)$/.test(file) || /\.tsbuildinfo$|\.test\./.test(file));
    if (stray.length > 0) throw new Error(`${tarball} holds files it should not: ${stray.join(", ")}`);
  }

  const app = join(project, "app");
  mkdirSync(app);
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "plandl-packages-check", private: true, type: "module" }));
  const three = JSON.parse(readFileSync(join(root, "modules/renderer-3d/package.json"), "utf8")).devDependencies;
  run("npm", ["install", "--no-audit", "--no-fund", "--prefer-offline", "--loglevel=error", ...tarballs, "@resvg/resvg-js@^2.6.2", `three@${three.three}`, `@types/three@${three["@types/three"]}`], { cwd: app });

  const example = readFileSync(join(root, "test/plans/two-storey.plandl.json"), "utf8");
  writeFileSync(join(app, "example.plandl.json"), example);

  // Node: the stable APIs end to end.
  writeFileSync(join(app, "node.mjs"), `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planId, resolveSource } from "@plandl/core";
import { renderSvg } from "@plandl/svg";
import { renderPng } from "@plandl/svg/png";
import { buildScene, cityList, modelSpeech, sunPosition } from "@plandl/3d";
import { viewLink, parseViewLink } from "@plandl/viewer/link";
import { walkerFigure } from "@plandl/viewer/walker";
import "@plandl/svg/lang/fr";
import "@plandl/3d/lang/fr";
import german from "@plandl/viewer/lang/de";
const source = readFileSync("example.plandl.json", "utf8");
const { plan } = resolveSource(source);
assert.equal(plan.diagnostics.filter((d) => d.severity === "error").length, 0);
const svg = renderSvg(plan);
assert.match(svg, /^<svg/);
assert.match(renderSvg(plan, { language: "de", words: german }), /PlanDL-Grundriss/);
assert.match(renderSvg(plan, { language: "fr" }), />HAUT</);
assert.equal(modelSpeech({ language: "fr" }).city("London"), "Londres");
assert.equal(modelSpeech({ language: "de" }).city("Rome"), "Rom");
assert.equal(cityList([{ name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" }])[0].utcOffset, 1);
assert.ok(renderPng(svg, { width: 400 }).png.length > 1000);
assert.ok(buildScene(plan).solids.length > 10);
assert.ok(Number.isFinite(sunPosition({ latitude: 51.5, longitude: 0, utcOffset: 0, dayOfYear: 172, minutes: 12 * 60 }).altitude));
const state = { mode: "3d", rotate: 90, mirror: false, grid: true, labels: true, clearances: false, units: "metric" };
const id = await planId(source);
assert.equal(parseViewLink(viewLink(id, state))?.state?.rotate, 90);
assert.match(walkerFigure({ point: { x: 1000, y: 1000 }, heading: 0, frame: { x: 0, y: 5000 }, scale: 0.1 }), /^<g class="plandl-walker"/);
console.log("node: ok");
`);
  process.stdout.write(run(process.execPath, ["node.mjs"], { cwd: app }));

  // Browser: every entry bundles, as an app's bundler sees the packages.
  for (const entry of ["@plandl/svg", "@plandl/3d/viewer", "@plandl/viewer", "@plandl/viewer/element", "@plandl/svg/lang/ja", "@plandl/3d/lang/ja", "@plandl/viewer/lang/ja"]) {
    const result = await build({ stdin: { contents: `export * from "${entry}";`, resolveDir: app }, bundle: true, write: false, format: "esm", platform: "browser", logLevel: "error", minify: true });
    console.log(`browser: ${entry} bundles (${Math.round(result.outputFiles[0].contents.length / 1024)} KB minified)`);
  }
  for (const file of ["dist/plandl-viewer.js", "dist/plandl-3d.js", "dist/viewer.css", "dist/plandl-lang-de.js"]) {
    readFileSync(join(app, "node_modules/@plandl/viewer", file));
  }

  // Types: a consumer's TypeScript against the published declarations.
  writeFileSync(join(app, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", strict: true, noEmit: true, skipLibCheck: false, lib: ["ES2022", "DOM"], types: [] }, files: ["app.ts"] }));
  writeFileSync(join(app, "app.ts"), `
import { resolveSource, type ResolvedPlan, type Diagnostic, type Units } from "@plandl/core";
import { renderSvg, type RenderOptions } from "@plandl/svg";
import { buildScene, modelSpeech, type ModelSpeech, type Scene3D } from "@plandl/3d";
import { PlanViewer3D } from "@plandl/3d/viewer";
import { mountViewer, type CityOption, type PlanViewState, type ViewerHandle, type ViewerWords } from "@plandl/viewer";
import french from "@plandl/viewer/lang/fr";
const { plan }: { plan: ResolvedPlan } = resolveSource('{"version":"1.0","plan:Flat":{"grid":{"lines_x":[9000],"lines_y":[6000]},"room:Living":{"type":"living","x":[0,1],"y":[0,1]}}}');
const errors: Diagnostic[] = plan.diagnostics;
const units: Units = "us";
const options: RenderOptions = { units };
const svg: string = renderSvg(plan, options);
const scene: Scene3D = buildScene(plan);
declare const element: HTMLElement;
const words: ViewerWords = french;
const cities: CityOption[] = [{ name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" }];
const viewer: ViewerHandle = mountViewer(element, { source: "", controls: { sun: false }, language: "fr", words: { walk: words.walk }, cities, city: "Vienna" });
viewer.setLanguage("en");
const state: PlanViewState = viewer.state();
const model = new PlanViewer3D(element, { language: "fr", words: { petCat: words.petCat } });
model.setLanguage("en");
const speech: ModelSpeech = modelSpeech({ language: "fr", words });
export { errors, speech, svg, scene, state, PlanViewer3D };
`);
  run(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", "."], { cwd: app });
  console.log("types: ok");
  console.log(`check-packages: ${tarballs.length} packages install, import, bundle and typecheck${keep ? ` (kept in ${project})` : ""}`);
} finally {
  if (!keep) rmSync(project, { recursive: true, force: true });
}
