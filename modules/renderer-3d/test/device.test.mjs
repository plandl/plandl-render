// node --test modules/renderer-3d/test/*.test.mjs (after npm run build) — which devices draw the costlier light.
import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPUTER_QUERY, strongGraphics } from "../dist/device.js";

test("a wide screen with a fine pointer has strong graphics; without a window there are none", () => {
  assert.equal(typeof globalThis.matchMedia, "undefined");
  assert.equal(strongGraphics(), false);
  const queries = [];
  globalThis.matchMedia = (query) => {
    queries.push(query);
    return { matches: true };
  };
  try {
    assert.equal(strongGraphics(), true);
    assert.deepEqual(queries, [COMPUTER_QUERY]);
  } finally {
    delete globalThis.matchMedia;
  }
});
