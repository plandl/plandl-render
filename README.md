# PlanDL drawing

Draws floor plans written in [PlanDL](https://github.com/plandl/plandl), an LLM-first language for floor plans: as SVG and PNG, as a 3D model with sunlight that you can walk through, and in a viewer for any web page. [plandl.org](https://plandl.org) shows all three.

| Package | Folder | What it does |
|---|---|---|
| [`@plandl/svg`](https://www.npmjs.com/package/@plandl/svg) | `modules/renderer` | Deterministic SVG drawings and furniture symbols; `@plandl/svg/png` makes PNGs with resvg |
| [`@plandl/3d`](https://www.npmjs.com/package/@plandl/3d) | `modules/renderer-3d` | The 3D model, the sun and walking; `@plandl/3d/viewer` shows it with three.js |
| [`@plandl/viewer`](https://www.npmjs.com/package/@plandl/viewer) | `modules/viewer` | The viewer on plandl.org and plandl.com, 2D and 3D with its controls: `mountViewer`, a `<plandl-viewer>` element, and `plandl-viewer.js` for a script tag |

Reading and checking plans is [`@plandl/core`](https://www.npmjs.com/package/@plandl/core), from [plandl/plandl](https://github.com/plandl/plandl). The documentation is on plandl.org: [3D view](https://plandl.org/docs/3d-view/) and [Embed a plan](https://plandl.org/docs/embed/).

## Development

Use Node.js 26.13.0 or newer. Until the next package release, the new attic, stair and plot geometry requires the compiler from [plandl/plandl](https://github.com/plandl/plandl). Check it out beside this repository, then run the following commands.

```sh
npm ci
npm --prefix ../plandl ci
npm --prefix ../plandl run build
npm run try -- ../plandl
npm run build
npm test
```

`npm install` brings the released `@plandl/core` back.

## History

Until December 2026 this was part of plandl/plandl. Each commit from before then names the one it was made from in its `Original-commit` line. Those are in plandl/plandl-archive, which is private.

## License

[MIT](LICENSE). PlanDL is created by [Dmitry Degtyarev](https://www.linkedin.com/in/mitek/).
