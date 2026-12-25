// Prepares a release of @plandl/svg, @plandl/3d and @plandl/viewer at one version, their own; the language's packages,
// @plandl/core and plandl, are released from plandl/plandl. This script does everything but publish:
//   1. sets the version in the three packages and where they depend on each other. Their range of @plandl/core is left:
//      raise it by hand when the drawing needs something a newer core has;
//   2. refreshes package-lock.json, builds and runs the tests;
//   3. packs the three into release/<version>/;
//   4. installs those tarballs into an empty project and checks them (scripts/check-packages.mjs);
//   5. prints the commands that publish them, in dependency order. A maintainer runs those.
//   npm run release -- 1.0.0
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PACKAGES } from "./packages.mjs";

const root = resolve(import.meta.dirname, "..");
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("Usage: npm run release -- <version>, e.g. 1.0.0 or 1.1.0-next.1");
  process.exit(1);
}
const step = (text) => console.log(`\n== ${text}`);
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: "inherit" });

step(`Setting every package to ${version}`);
const manifests = PACKAGES.map(({ dir }) => dir);
for (const dir of manifests) {
  const path = join(root, dir, "package.json");
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  manifest.version = version;
  for (const field of ["dependencies", "peerDependencies"]) {
    for (const name of Object.keys(manifest[field] ?? {})) if (PACKAGES.some((one) => one.name === name)) manifest[field][name] = version;
  }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${manifest.name} ${version}`);
}
step("Building and testing");
run("npm", ["install", "--no-audit", "--no-fund"]);
run("npm", ["test"]);
run("npm", ["run", "build"]);

step(`Packing into release/${version}`);
const out = join(root, "release", version);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const tarballs = PACKAGES.map(({ dir }) => {
  const name = execFileSync("npm", ["pack", "--silent", "--pack-destination", out], { cwd: join(root, dir), encoding: "utf8" }).trim().split("\n").pop();
  console.log(`release/${version}/${name}`);
  return name;
});

step("Checking the tarballs as an outside project gets them");
run(process.execPath, ["scripts/check-packages.mjs", "--from", out]);

const tag = version.includes("-") ? " --tag next" : "";
step("Ready. To publish, signed in to npm as the owner of the @plandl scope (npm whoami), run in this order:");
for (const name of tarballs) console.log(`npm publish release/${version}/${name} --access public${tag}`);
console.log(`\nThen commit the version change ("${version}"), tag it v${version} and push.`);
