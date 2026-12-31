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

Options: `grid`, `gridLabels` (`"dimensions"` or `"numbers"`), `labels`, `clearances`, `storey`, `units` (`"metric"` or `"us"`), `keepGridSpace`, `sunlight` and `sunlitGround` (`sunPatches` and `sunlitGround` in `@plandl/3d` work them out), `north` (a compass, its needle this many degrees clockwise from the top of the drawing), `issues` (diagnostics to mark in red on the plan, numbered by their position in the list; `orientDiagnostic` in `@plandl/core` turns a warning's place for a turned plan), `language` and `words` (below).

## Languages

What the drawing writes and says itself (UP on a stair, "open below", the compass's letter, its name for screen readers, what the pointer shows on the grid) is in English, or in German (`de`), Spanish (`es`), French (`fr`), Italian (`it`), Japanese (`ja`), Polish (`pl`), Brazilian Portuguese (`pt`), Russian (`ru`), Turkish (`tr`) or Simplified Chinese (`zh`). Import the language, and ask for it:

```js
import "@plandl/svg/lang/de";
const svg = renderSvg(plan, { language: "de" });
```

- Numbers have the language's decimal mark. The names and labels in the plan are drawn as they are.
- `de-AT` is served by `de`. A language that is not loaded is drawn in English, with a warning in the console.
- `words` puts words of your own over the language's, or gives a language there is no file for: `{ language: "nl", words: { stairUp: "OP", … } }`. What is left out is in English. The type `DrawingWords` lists them.
- `@plandl/3d` and `@plandl/viewer` take `language` and `words` in the same way. `@plandl/viewer/lang/de` loads the words of all three packages, `@plandl/3d/lang/de` those of the 3D view.

## PNG, in Node

`@plandl/svg/png` turns the SVG into a PNG with [resvg](https://github.com/yisibl/resvg-js), set in the Roboto subset this package ships. Install the optional peer first:

```sh
npm install @resvg/resvg-js
```

```js
import { renderPng } from "@plandl/svg/png";
const { png, width, height } = renderPng(svg, { width: 1600 });
```

A PNG is in the language of its SVG. Roboto here has the Latin, Cyrillic and Greek letters, but no Chinese or Japanese: a drawing with any, in its own words or a room's name, takes them from the system's fonts, which adds about a second. Where the system has none, as on many servers, those characters are left out, unless you give a font that has them, such as [Noto Sans SC or JP](https://github.com/notofonts/noto-cjk):

```js
renderPng(svg, { fontFiles: ["fonts/NotoSansJP-Regular.otf", "fonts/NotoSansJP-Bold.otf"], systemFonts: false });
```

MIT. `@plandl/svg`, `@plandl/3d` and `@plandl/viewer` are released together from [plandl/plandl-render](https://github.com/plandl/plandl-render), with one version of their own. They read plans with [`@plandl/core`](https://www.npmjs.com/package/@plandl/core), any release of the same major version.
