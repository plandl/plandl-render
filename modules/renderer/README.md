# @plandl/svg

Deterministic SVG drawings of [PlanDL](https://plandl.org) floor plans: walls, doors and their swings, windows, furniture symbols, room names and areas, the grid and its dimensions. The same plan and options always give the same bytes. Runs anywhere `@plandl/core` does.

```sh
npm install @plandl/svg
```

```js
import { resolveSource } from "@plandl/core";
import { renderSvg } from "@plandl/svg";

const { plan } = resolveSource(source);
const svg = renderSvg(plan, { units: "us", clearances: true });
```

Options: `grid`, `gridLabels` (`"dimensions"` or `"numbers"`), `labels`, `clearances`, `storey`, `units` (`"metric"` or `"us"`), `keepGridSpace`, `sunlight`, `north` (a compass, its needle this many degrees clockwise from the top of the drawing), `issues` (diagnostics to mark in red on the plan, numbered by their position in the list; `orientDiagnostic` in `@plandl/core` turns a warning's place for a turned plan), `language` (a BCP 47 tag, for the decimal mark) and `words` (what the drawing writes itself, such as UP on a stair, in place of English; `@plandl/viewer/lang/<code>` has them in ten languages).

## PNG, in Node

`@plandl/svg/png` turns the SVG into a PNG with [resvg](https://github.com/yisibl/resvg-js), set in the Roboto subset this package ships. Install the optional peer first:

```sh
npm install @resvg/resvg-js
```

```js
import { renderPng } from "@plandl/svg/png";
const { png, width, height } = renderPng(svg, { width: 1600 });
```

MIT. `@plandl/svg`, `@plandl/3d` and `@plandl/viewer` are released together from [plandl/plandl-render](https://github.com/plandl/plandl-render), with one version of their own. They read plans with [`@plandl/core`](https://www.npmjs.com/package/@plandl/core), any release of the same major version.
