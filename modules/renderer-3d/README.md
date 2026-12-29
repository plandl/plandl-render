# @plandl/3d

3D models of [PlanDL](https://plandl.org) floor plans, and the [three.js](https://threejs.org) viewer plandl.org and plandl.com use: walls with their openings, floors and stairs, roofs, furniture, the garden, the sun's position for a place and a time and the sunlit floor through the windows, lamps after dark, doors that open, and walking through the house.

```sh
npm install @plandl/3d three
```

## Entries

| Import | What it has | three.js |
| --- | --- | --- |
| `@plandl/3d` | `buildScene(plan)` (the model as plain solids, `Scene3D`), `sunPosition`, `daylight`, `sunPatches`, `seasonAt`, the walking world, door keys, the `STYLES` | no |
| `@plandl/3d/viewer` | `PlanViewer3D`: the model on a canvas it adds to an element of yours, with a camera to turn, the sky, shadows, walking and doors | yes |

```js
import { resolveSource } from "@plandl/core";
import { buildScene } from "@plandl/3d";
import { PlanViewer3D } from "@plandl/3d/viewer";

const { plan } = resolveSource(source); // the plan's JSON, as text
const viewer = new PlanViewer3D(document.querySelector("#model")); // a <div>
viewer.show(buildScene(plan));
```

The canvas takes its size from your styles, and follows it when it changes:

```css
#model { height: 600px; }
#model canvas { display: block; width: 100%; height: 100%; }
```

The model is drawn plainly until it is given a style, which loads what that is drawn with the first time:

```js
await viewer.setStyle("country"); // "off", "modern", "art-deco" or "country"
```

In a style the garden has the trees that grow where the house stands, if you say where: `viewer.show(scene, { place: { latitude: 59.3, longitude: 18.1 } })`.

`three` is a peer dependency (`^0.187.0`), so an app has one copy of it. For a viewer with its controls, the 2D drawing and Sun & weather, use [`@plandl/viewer`](https://www.npmjs.com/package/@plandl/viewer).

MIT. `@plandl/svg`, `@plandl/3d` and `@plandl/viewer` are released together from [plandl/plandl-render](https://github.com/plandl/plandl-render), with one version of their own. They read plans with [`@plandl/core`](https://www.npmjs.com/package/@plandl/core), any release of the same major version.
