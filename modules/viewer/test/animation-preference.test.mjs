// node --test modules/viewer/test/*.test.mjs (after npm run build) — the Animations choice remembered on the site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlsMarkup } from "../dist/controls-template.js";
import { animationPreference, onAnimationChange, setAnimationPreference } from "../dist/animation-preference.js";
import { showAnimations } from "../dist/controls.js";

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

test("On until the reader turns them off, and On is not stored", () => {
  const items = page();
  assert.equal(animationPreference(), true);
  setAnimationPreference(false);
  assert.equal(items.get("plandl-animations"), "off");
  assert.equal(animationPreference(), false);
  setAnimationPreference(true);
  assert.equal(items.has("plandl-animations"), false);
  assert.equal(animationPreference(), true);
});

test("what the Walking switch stored is cleared away", () => {
  const items = page();
  items.set("plandl-walking", "solid");
  animationPreference();
  assert.equal(items.has("plandl-walking"), false);
});

test("every viewer on the page hears the choice, and other tabs' changes", () => {
  page();
  const heard = [];
  onAnimationChange((on) => heard.push(on));
  setAnimationPreference(false);
  const storage = (key, newValue) => Object.assign(new Event("storage"), { key, newValue });
  window.dispatchEvent(storage("plandl-animations", null));
  window.dispatchEvent(storage("plandl-style", "off"));
  window.dispatchEvent(storage("plandl-animations", "off"));
  assert.deepEqual(heard, [false, true, false]);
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
  onAnimationChange((on) => heard.push(on));
  assert.equal(animationPreference(), true);
  setAnimationPreference(false);
  assert.deepEqual(heard, [false]);
});

test("More has Animations, On and Off, and no Walking", () => {
  const markup = controlsMarkup();
  const buttons = [...markup.matchAll(/data-animations="(\w+)"[^>]*>([^<]+)</g)].map(([, value, name]) => [value, name]);
  assert.deepEqual(buttons, [["on", "On"], ["off", "Off"]]);
  assert.doesNotMatch(markup, /data-walking|>Walking</);
  assert.match(controlsMarkup({ animations: false }), /plandl-menu-animations" hidden/);
});

test("where the system asks for reduced motion the switch stands greyed at Off", () => {
  const button = (value) => ({ dataset: { animations: value }, disabled: false, pressed: "", setAttribute(_, pressed) { this.pressed = pressed; } });
  const buttons = [button("on"), button("off")];
  const shown = () => buttons.map(({ pressed, disabled }) => [pressed, disabled]);
  showAnimations(buttons, true);
  assert.deepEqual(shown(), [["true", false], ["false", false]]);
  showAnimations(buttons, false);
  assert.deepEqual(shown(), [["false", false], ["true", false]]);
  globalThis.matchMedia = () => ({ matches: true });
  try {
    showAnimations(buttons, true);
    assert.deepEqual(shown(), [["false", true], ["true", true]]);
  } finally {
    delete globalThis.matchMedia;
  }
});
