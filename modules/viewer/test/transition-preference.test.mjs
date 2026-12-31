// node --test modules/viewer/test/*.test.mjs (after npm run build) — the Transitions choice remembered on the site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlsMarkup } from "../dist/controls-template.js";
import { transitionPreference, onTransitionChange, setTransitionPreference } from "../dist/transition-preference.js";
import { showTransitions } from "../dist/controls.js";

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
  assert.equal(transitionPreference(), true);
  setTransitionPreference(false);
  assert.equal(items.get("plandl-transitions"), "off");
  assert.equal(transitionPreference(), false);
  setTransitionPreference(true);
  assert.equal(items.has("plandl-transitions"), false);
  assert.equal(transitionPreference(), true);
});

test("what the Walking switch stored is cleared away", () => {
  const items = page();
  items.set("plandl-walking", "solid");
  transitionPreference();
  assert.equal(items.has("plandl-walking"), false);
});

test("every viewer on the page hears the choice, and other tabs' changes", () => {
  page();
  const heard = [];
  onTransitionChange((on) => heard.push(on));
  setTransitionPreference(false);
  const storage = (key, newValue) => Object.assign(new Event("storage"), { key, newValue });
  window.dispatchEvent(storage("plandl-transitions", null));
  window.dispatchEvent(storage("plandl-style", "off"));
  window.dispatchEvent(storage("plandl-transitions", "off"));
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
  onTransitionChange((on) => heard.push(on));
  assert.equal(transitionPreference(), true);
  setTransitionPreference(false);
  assert.deepEqual(heard, [false]);
});

test("More has Transitions, On and Off, and no Walking", () => {
  const markup = controlsMarkup();
  const buttons = [...markup.matchAll(/data-transitions="(\w+)"[^>]*>([^<]+)</g)].map(([, value, name]) => [value, name]);
  assert.deepEqual(buttons, [["on", "On"], ["off", "Off"]]);
  assert.match(markup, /plandl-menu-transitions"><span>Transitions</);
  assert.doesNotMatch(markup, /data-walking|>Walking</);
  assert.match(controlsMarkup({ transitions: false }), /plandl-menu-transitions" hidden/);
});

test("where the system asks for reduced motion the switch stands greyed at Off", () => {
  const button = (value) => ({ dataset: { transitions: value }, disabled: false, pressed: "", setAttribute(_, pressed) { this.pressed = pressed; } });
  const buttons = [button("on"), button("off")];
  const shown = () => buttons.map(({ pressed, disabled }) => [pressed, disabled]);
  showTransitions(buttons, true);
  assert.deepEqual(shown(), [["true", false], ["false", false]]);
  showTransitions(buttons, false);
  assert.deepEqual(shown(), [["false", false], ["true", false]]);
  globalThis.matchMedia = () => ({ matches: true });
  try {
    showTransitions(buttons, true);
    assert.deepEqual(shown(), [["false", true], ["true", true]]);
  } finally {
    delete globalThis.matchMedia;
  }
});
