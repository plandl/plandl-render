# AGENTS.md

This repository draws floor plans written in PlanDL. The language, its checker and the `plandl` CLI are in [plandl/plandl](https://github.com/plandl/plandl); the documentation and the example plans are on [plandl.org](https://plandl.org), whose repository, plandl/plandl.org, is private. It is MIT-licensed.

## Repository structure

- `modules/renderer` (`@plandl/svg`): the deterministic SVG renderer and furniture symbols, and PNGs with resvg (`src/png.ts`, `fonts/`).
- `modules/renderer-3d` (`@plandl/3d`): the 3D model, the sun and walking, and the three.js viewer. `src/styled/` draws the styles (Modern, Art Deco, Country), loaded when one is chosen: `styles.ts` has each one's materials, `furniture.ts` its furniture; `neighbour-homes.ts` is written by `node modules/renderer-3d/dev/neighbours.mjs` from the plans in `dev/neighbours`. An apartment has the building's corridor outside its door (`apartment.ts`) and, for a walker, a city round it: `city-plan.ts` says where everything in it stands, `styled/city.ts` draws it in a style and `city-blocks.ts` in the plain look. `src/transitions/` moves between views. `dev/` builds a page that shows every test plan's roof.
- `modules/viewer` (`@plandl/viewer`): the plan viewer with its controls, used by plandl.org's figures (`src/auto.ts`) and playground, and by plandl.com. Its styles are in `style/`. Every word a reader sees or hears is in the `src/words.ts` of the package that says it, in English, and in that package's `src/lang/` in ten other languages (the viewer's files join the three): a new word goes into each of them (`modules/viewer/test/languages.test.mjs` checks), and nothing a reader sees is written elsewhere. `modules/renderer/src/language.ts` finds a language for all three. `scripts/build-viewer.mjs` makes the files for a script tag; `node modules/viewer/dev/build.mjs [folder of plans]` makes a page to try the viewer on.
- `test`: the plans the tests draw (`test/plans`, copies that need not follow plandl.org's examples) and helpers. `test/browser.mjs` opens Chrome for `modules/viewer/test/browser.test.mjs`, which is skipped where there is none.

The three packages are published to npm together, with one version of their own, and take any `@plandl/core` of the same major version. Use only its stable entries, `@plandl/core`, `@plandl/core/geometry` and `@plandl/core/highlight`, in `src`; the tests may use `/internal`. If the drawing needs something core does not export, add it to `/geometry` in plandl/plandl first. Each package's `.` entry is its stable API; `@plandl/viewer/internal` is for plandl.org's playground and changes in any release. `npm run packages:check` packs, installs, bundles and typechecks the three; `npm run release <version>` sets the version, runs the checks and packs the tarballs for a maintainer to publish.

## Working on it

Node.js 26.13.0 (`.nvmrc`).

```sh
npm install
npm run build
npm test
npm run try -- ../plandl   # draw with the @plandl/core built in a checkout of plandl/plandl; npm install undoes it
```

Keep output deterministic: the same plan gives the same SVG, byte for byte. When the drawing or the viewer changes how it looks, plandl.org's clips and pictures may need making again.

## After a release

A release of the drawing is not out until what draws with it has the new version. In order:

1. Tag the version commit `v<version>` on `main`.
2. plandl.org: the packages in `package.json` **and** in `modules/playground/package.json`, the front page's live editor. Its `scripts/packages.test.mjs` fails when one is left behind. Take its clips and pictures again if the drawing, the viewer or its controls look different.
3. plandl.com: the editor and viewer, and every backend that bundles the packages, the MCP server included.
4. [SkyPlanDL](https://github.com/plandl/skyplandl): `package.json`.
5. The `plandl` command, in plandl/plandl, pins the exact `@plandl/svg` it was released with, so `npx plandl png` keeps the old drawing until `plandl` is released again.

The maintainers' full checklist, with the deployments, is `AGENTS.md` in the private plandl.com repository.

## Contributing

- Report bugs as [GitHub issues](https://github.com/plandl/plandl-render/issues). Changes to the language are discussed in [plandl/plandl](https://github.com/plandl/plandl/issues).
- Send changes as pull requests against `main`, with tests.
- Contributions are accepted under the [MIT License](LICENSE).

Do not add deployment configuration, account or resource ids, or credentials here.
