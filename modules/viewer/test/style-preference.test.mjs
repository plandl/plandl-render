// node --test modules/viewer/test/*.test.mjs (after npm run build) — the 3D view's style, remembered on the site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_STYLE, STYLE_NAMES, STYLES } from "@plandl/3d";
import { controlsMarkup } from "../dist/controls-template.js";
import { chosenStyle, onStyleChange, setStylePreference, stylePreference } from "../dist/style-preference.js";

/** A page's localStorage and window, enough for the preference: a Map, and an EventTarget for its events. */
function page() {
  const items = new Map();
  const storage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key)
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  globalThis.window = new EventTarget();
  return items;
}

test("the page's style until the reader chooses one, and then the reader's", () => {
  const items = page();
  assert.equal(chosenStyle(), undefined);
  assert.equal(stylePreference(), DEFAULT_STYLE);
  assert.equal(stylePreference("country"), "country");
  assert.equal(items.size, 0, "nothing is stored by looking");
  setStylePreference("art-deco");
  assert.equal(items.get("plandl-style"), "art-deco");
  assert.equal(stylePreference("country"), "art-deco");
  setStylePreference("off");
  assert.equal(stylePreference("country"), "off", "Off is a choice like the others");
  // The default too: a later release may start in another.
  setStylePreference(DEFAULT_STYLE);
  assert.equal(items.get("plandl-style"), DEFAULT_STYLE);
});

test("an unknown stored value is no choice, and what Shading stored is cleared away", () => {
  const items = page();
  items.set("plandl-style", "baroque");
  items.set("plandl-shading", "on");
  assert.equal(stylePreference(), DEFAULT_STYLE);
  assert.equal(items.has("plandl-shading"), false);
});

test("every view on the page hears the choice, and other tabs' changes", () => {
  page();
  const heard = [];
  onStyleChange((style) => heard.push(style));
  setStylePreference("modern");
  const storage = (key, newValue) => Object.assign(new Event("storage"), { key, newValue });
  window.dispatchEvent(storage("plandl-style", "off"));
  window.dispatchEvent(storage("plandl-units", "us"));
  window.dispatchEvent(storage("plandl-style", null));
  assert.deepEqual(heard, ["modern", "off", undefined]);
});

test("without storage the switch still works for the page", () => {
  Object.defineProperty(globalThis, "localStorage", {
    get() {
      throw new Error("blocked");
    },
    configurable: true
  });
  globalThis.window = new EventTarget();
  const heard = [];
  onStyleChange((style) => heard.push(style));
  assert.equal(stylePreference(), DEFAULT_STYLE);
  setStylePreference("country");
  assert.deepEqual(heard, ["country"]);
});

test("More has a button for each style, and no Shading", () => {
  const buttons = [...controlsMarkup().matchAll(/data-style="([\w-]+)"[^>]*>([^<]+)</g)].map(([, style, name]) => [style, name]);
  assert.deepEqual(
    buttons,
    STYLES.map((style) => [style, STYLE_NAMES[style]])
  );
  assert.deepEqual(
    buttons.map(([, name]) => name),
    ["Off", "Modern", "Art Deco", "Country"]
  );
  assert.doesNotMatch(controlsMarkup(), /shading/i);
  assert.match(controlsMarkup({ style: false }), /plandl-menu-style" hidden/);
});
