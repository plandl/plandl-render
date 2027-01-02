# @plandl/viewer

A [PlanDL](https://plandl.org) floor plan in a web page, as plandl.org and plandl.com show it: the 2D drawing and the 3D model, walking through it, the sun on its floor for a place and a day, storeys, rotate and mirror, metric or U.S. units, and full screen. No framework.

```sh
npm install @plandl/viewer three
```

```js
import { mountViewer } from "@plandl/viewer";
import "@plandl/viewer/style.css";

const viewer = mountViewer(document.querySelector("#plan"), {
  source: planJson, // the plan's JSON, as text: {"version":"1.0","plan:House":{...}}
  onViewChange: (state) => console.log(state.mode, state.camera)
});
viewer.apply({ mode: "3d", look: "outside" });
```

three.js and the 3D view load the first time a reader turns 3D on: a bundler splits `@plandl/3d/viewer` into a chunk of its own.

## Options

`source` · `placed` (the plans a plot spec's buildings name by hash) · `state` (a view to open on) · `style` (`"off"`, `"modern"`, `"art-deco"` or `"country"`: how the 3D view is drawn until the reader chooses) · `controls` (`{ sun, rotate, units, style, transitions, drawing: false }` to leave one out; `source` and `editorLink` to add them) · `gridLabels` · `planKey` (a name to remember the plan's north under) · `alt` · `language` and `words` ([Languages](#languages)) · `cities` and `city` ([Cities](#cities)) · `fullscreen: false` · `storage` (`"memory"` where `localStorage` is not allowed) · `three` (another way to load the 3D view: a function, or the address of `plandl-3d.js`) · `onViewChange`.

The handle: `state()`, `apply(state)`, `setSource(json, placed?)`, `applyPatch(patch)` (a [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) to the plan shown, which returns the changed plan's text and what changed), `walkIn(spot)` (flies down to a spot on the plan and walks from there), `setLanguage(language?, words?)`, `destroy()`. Several viewers on one page share Grid, Labels, Clearances and units, as one reader's choice.

## Styles

More has the 3D view's **Style**: Off, Modern, Art Deco or Country. Off is the plain model, without ambient occlusion; the others furnish it, plant round it the trees that grow at the place chosen in Sun, and add the weather to it: its button is then called Sun & weather. In them a click also pulls out a chair, opens a cupboard and draws the curtains. The reader's choice is kept in `localStorage`, and every viewer on the site follows it, in other tabs too. Until they choose, a viewer is drawn in the page's `style`, or in `DEFAULT_STYLE` of `@plandl/3d`. To settle it yourself, give `style` and hide the row:

```js
mountViewer(element, { source: planJson, style: "off", controls: { style: false } });
```

Work that blocks the page for longer than 0.4 s, such as loading the 3D view, putting on a style or building a changed plan's model, shows a pill over the plan that says so. The Sun's sliders, walking and plans given with `setSource` in quick succession, as while one is typed, never show it.

A style given to `apply`, or in a view link, is shown without being remembered. `state()` has the style and, in one of the furnished ones, the weather. An apartment is not shown from outside: it has no Outside button, and `look: "outside"` shows it from the top. The view moves between the drawing, 3D and Outside, and as it turns or changes style; for a reader who asks their device for reduced motion it changes at once.

More also has **Transitions**. Off, the drawing no longer stands up into the model and the camera no longer flies: another view, storey or style shows at once. It is kept and followed as the style is; `controls: { transitions: false }` hides the row. Where the reader's system asks for reduced motion, there are none.

## Languages

Besides English the viewer speaks German (`de`), Spanish (`es`), French (`fr`), Italian (`it`), Japanese (`ja`), Polish (`pl`), Brazilian Portuguese (`pt`), Russian (`ru`), Turkish (`tr`) and Simplified Chinese (`zh`). Import the ones the page needs; a page that imports none carries none.

```js
import "@plandl/viewer/lang/de";

const viewer = mountViewer(element, { source: planJson, language: "de" });
viewer.setLanguage("en"); // the same view, in English
```

- Without `language`, the viewer speaks the language of the nearest `lang` attribute, `<html lang>` in the end, if its words are loaded; otherwise English. `de-AT` is served by `de`.
- Buttons, menus, titles, hints, messages, what a screen reader says and the words the drawing writes are translated, and dates, times and numbers are written as the language has them. The plan's own names and labels, and the compiler's messages, stay as they are.
- `words` puts words of your own over the viewer's, or gives a language it does not have: `mountViewer(element, { language: "nl", words: { walk: "Lopen", … } })`. What is left out is in English. The type `ViewerWords` lists them.
- To load a language only when it is wanted, `await import("@plandl/viewer/lang/ja")` before `mountViewer` or `setLanguage`.
- The file has the words of the drawing and the model too: with it, `renderSvg` of `@plandl/svg` and `PlanViewer3D` and `modelSpeech` of `@plandl/3d` take the same `language` and `words`. A page that uses only those imports `@plandl/svg/lang/de` or `@plandl/3d/lang/de`.

## Cities

The Sun panel lists 34 cities. `cities` gives it a list of your own, in your order, and `city` names the one it shows until the reader chooses:

```js
import { CITIES } from "@plandl/3d";

mountViewer(element, {
  source: planJson,
  cities: [
    { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" },
    { name: "Delhi", latitude: 28.61, longitude: 77.21, utcOffset: 5.5 }
  ],
  city: "Vienna"
});
// Or the built-in cities and one more: cities: [...CITIES, { name: "Vienna", … }]
```

- With a `timeZone` (an IANA name) the panel's clock has summer time while the city does. With `utcOffset`, hours ahead of UTC, it has standard time all year, as the built-in cities do. The minutes of a view (`state().sun`) are standard time either way.
- Without `city`, London is shown if it is listed, else the first city. `[]` offers a latitude and longitude only.
- The place the reader chose before on the site, or one in a view or a link, is shown even if it is not listed. To open on a place whatever the reader chose, give it in `state: { sun }`.
- The built-in cities' names are translated; other names are shown as written, or by `words: { cities: { Vienna: "Wien" } }`.
- A city without a name, with a coordinate that is missing or out of range, with neither time zone nor offset, or listed twice throws an error that names it. `cityList` of `@plandl/3d` is the same check, for a list of places outside the viewer.

## Without a bundler

```html
<link rel="stylesheet" href="https://unpkg.com/@plandl/viewer/dist/viewer.css">
<figure class="plandl-view" data-source='{"version":"1.0","plan:House":{"grid":{"lines_x":[9000],"lines_y":[6000]},"room:Living":{"type":"living","x":[0,1],"y":[0,1]}}}'></figure>
<script defer src="https://unpkg.com/@plandl/viewer/dist/plandl-viewer.js"
        data-plandl-3d="https://unpkg.com/@plandl/viewer/dist/plandl-3d.js"></script>
```

`plandl-viewer.js` shows every `figure.plandl-view[data-source]` on the page (`data-placed`, `data-plan`, `data-alt`, `data-grid-labels`, `data-editor-link`, `data-clearances`, `data-style`, `data-cities` (as JSON), `data-city`, and `data-view`: `outside`, or a view link's query such as `3d` or `2d&amp;rot=90&amp;ft`). For another language, load its words first, and say so on the figure or on `<html>`:

```html
<html lang="de">
…
<script defer src="https://unpkg.com/@plandl/viewer/dist/plandl-lang-de.js"></script>
<script defer src="https://unpkg.com/@plandl/viewer/dist/plandl-viewer.js" …></script>
```

In a page that may not load anything, such as an MCP app, inline `plandl-3d.js` first: it sets `PlanDL3D`, which the viewer uses.

## The element

```js
import "@plandl/viewer/element";
import "@plandl/viewer/style.css";
```

```html
<plandl-viewer view="3d&roof" plan-style="country" hide="sun fullscreen">
  <script type="application/json">{"version":"1.0","plan:House":{…}}</script>
</plandl-viewer>
```

The element also takes `lang`, `cities` (as JSON) and `city`; changing `lang` changes its language. It fires `plandl-viewchange` with the view, and its `viewer` property is the handle.

## Links to a view

`@plandl/viewer/link` reads and writes plandl.com's view links, `https://plandl.com/view#<id>?3d&rot=90&sun=…`, with no DOM: `viewLink(id, state)`, `parseViewLink(url)`, `viewQuery(state)`, `parseViewQuery(query)`.

## The walker

Press **Walk** over the drawing, then a floor, and a small person seen from above stands there. A page that draws its own plan can show the same one: `@plandl/viewer/walker` (also part of `@plandl/viewer`) has no DOM and gives the figure's SVG, its pointer, its words and the distance a drag needs before it turns.

```js
import { WALK_CURSOR, WALK_HINT, walkerFigure, walkTurns } from "@plandl/viewer/walker";

// A group in sheet millimetres: plan point (x, y) is drawn at (x + frame.x, frame.y - y). scale is CSS px per millimetre.
overlay.innerHTML = walkerFigure({ point: { x: 4200, y: 3100 }, heading: Math.PI / 2, frame: { x: 0, y: 9000 }, scale: 0.08 });
```

`heading` is in radians anticlockwise from the drawing's +X, as `WalkWorld.viewFrom` in `@plandl/3d` gives it.

## Styling

The styles read `--plandl-*` custom properties, each falling back to the page's token of the same name (`--plandl-color-ink` reads `--color-ink`), then to a light default. Set either on `:root` or on the viewer.

How to put a plan on a page, every way: [Embed a plan](https://plandl.org/docs/embed/).

MIT. `@plandl/svg`, `@plandl/3d` and `@plandl/viewer` are released together from [plandl/plandl-render](https://github.com/plandl/plandl-render), with one version of their own. They read plans with [`@plandl/core`](https://www.npmjs.com/package/@plandl/core), any release of the same major version.
