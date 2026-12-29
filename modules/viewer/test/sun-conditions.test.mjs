// node --test modules/viewer/test/*.test.mjs (after npm run build) — the day, the time and the weather remembered on the site.
import assert from "node:assert/strict";
import { test } from "node:test";
import { onConditionsChange, parseConditions, rememberConditions, rememberedConditions } from "../dist/sun-conditions.js";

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

const evening = { dayOfYear: 290, minutes: 1200, weather: "rain" };

test("what the reader chose is remembered until Reset", () => {
  const items = page();
  assert.equal(rememberedConditions(), undefined);
  rememberConditions(evening);
  assert.deepEqual(rememberedConditions(), evening);
  rememberConditions(undefined);
  assert.equal(items.size, 0);
  assert.equal(rememberedConditions(), undefined);
});

test("only a whole and sensible choice is read back", () => {
  assert.deepEqual(parseConditions(JSON.stringify({ ...evening, more: 1 })), evening);
  for (const wrong of [
    null,
    "",
    "{",
    "null",
    "7",
    JSON.stringify({ ...evening, dayOfYear: 0 }),
    JSON.stringify({ ...evening, dayOfYear: 366 }),
    JSON.stringify({ ...evening, dayOfYear: 2.5 }),
    JSON.stringify({ ...evening, minutes: 1440 }),
    JSON.stringify({ ...evening, minutes: "12" }),
    JSON.stringify({ ...evening, weather: "hail" }),
    JSON.stringify({ dayOfYear: 3, minutes: 4 })
  ]) {
    assert.equal(parseConditions(wrong), undefined, String(wrong));
  }
});

test("the page's other viewers and other tabs hear of a choice and of Reset", () => {
  page();
  const heard = [];
  onConditionsChange((conditions) => heard.push(conditions));
  rememberConditions(evening);
  rememberConditions(undefined);
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "plandl-sun-conditions", newValue: JSON.stringify(evening) }));
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "plandl-grid", newValue: "0" }));
  assert.deepEqual(heard, [evening, undefined, evening]);
});
