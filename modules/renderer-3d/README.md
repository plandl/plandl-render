# @plandl/3d

3D models of [PlanDL](https://plandl.org) floor plans, and the [three.js](https://threejs.org) viewer plandl.org and plandl.com use: walls with their openings, floors and stairs, roofs, furniture, the garden, the sun's position for a place and a time and the sunlit floor through the windows, lamps after dark, doors that open, and walking through the house. An apartment is walked into from its building's corridor and has a made-up city outside its windows, seen from its storey.

```sh
npm install @plandl/3d three
```

## Entries

| Import | What it has | three.js |
| --- | --- | --- |
| `@plandl/3d` | `buildScene(plan)` (the model as plain solids, `Scene3D`), `sunPosition`, `daylight`, `sunPatches` (the sun on the rooms' floors; given the model as its fourth argument, with the shade the building, the trees and the neighbours throw there), `sunlitGround` (and on terraces, balconies and courtyards, less the shade on them), `seasonAt`, `CITIES` and `cityList`, `modelSpeech` (names in a language), the walking world, door keys, the `STYLES` | no |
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

## Languages

What the 3D view says itself is in English, or in German (`de`), Spanish (`es`), French (`fr`), Italian (`it`), Japanese (`ja`), Polish (`pl`), Brazilian Portuguese (`pt`), Russian (`ru`), Turkish (`tr`) or Simplified Chinese (`zh`), once the page has imported it:

```js
import "@plandl/3d/lang/de";
import { modelSpeech, seasonAt } from "@plandl/3d";

const viewer = new PlanViewer3D(element, { language: "de" }); // what the pointer says over curtains, a cupboard, a chair
viewer.setLanguage("en");

const speech = modelSpeech({ language: "de" }); // the names for controls of your own
speech.city("Rome"); // "Rom"
speech.weather("rain"); // "Regen"
speech.season(seasonAt(172, 52).name); // "Sommer"
speech.style("country"); // "Landhaus"
speech.failure(error); // why buildScene or PlanViewer3D failed, for a reader
```

`language` is a BCP 47 tag; `de-AT` is served by `de`, and a language that is not loaded is English. Without it `PlanViewer3D` speaks the language of the nearest `lang` attribute if that is loaded. `words` puts words of your own over the language's, or gives one there is no file for (the type `ModelWords` lists them). `@plandl/svg` takes both in the same way.

## Cities

`CITIES` are 34 cities for a list of places, with their standard time. `cityList` checks a list of your own, and works out each one's standard time from its time zone:

```js
import { CITIES, cityList, summerTime, sunPosition } from "@plandl/3d";

const cities = cityList([...CITIES, { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" }]);
const vienna = cities.at(-1); // utcOffset: 1
const dayOfYear = 172;
const clock = 14 * 60; // 14:00 there, in summer time
sunPosition({ ...vienna, dayOfYear, minutes: clock - summerTime(vienna, dayOfYear) });
```

A city has a `timeZone` or a `utcOffset` in hours. One that is wrong, or in the list twice, throws an error that names it.

`three` is a peer dependency (`^0.187.0`), so an app has one copy of it. For a viewer with its controls, the 2D drawing and Sun & weather, use [`@plandl/viewer`](https://www.npmjs.com/package/@plandl/viewer).

MIT. `@plandl/svg`, `@plandl/3d` and `@plandl/viewer` are released together from [plandl/plandl-render](https://github.com/plandl/plandl-render), with one version of their own. They read plans with [`@plandl/core`](https://www.npmjs.com/package/@plandl/core), any release of the same major version.
