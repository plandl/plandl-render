// node --test modules/renderer/test/*.test.mjs (after npm run build): wardrobes and cabinets with an angled or a rounded end on the drawing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cutEndsGeometry } from "@plandl/core/geometry";
import { resolveSource } from "@plandl/core/internal";
import { renderSvg } from "@plandl/svg";

const symbolsOf = (pieces) => {
  const { plan } = resolveSource(JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [4100], lines_y: [3600] }, "room:Room": { x: [0, 1], y: [0, 1], ...pieces } } }));
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return renderSvg(plan).split('<g data-furniture="').slice(1).map((text) => text.slice(0, text.indexOf("</g>")));
};
const numbers = (text) => text.match(/-?[\d.]+/g).map(Number);
const RUN = { wall: "top", offset: 500, width: 2000 };

test("each is drawn in its own outline, and says how its ends are cut", () => {
  for (const [kind, depth, more, ends, shape] of [
    ["wardrobe", 700, { angled: "end" }, { END: "ANGLED" }, "ANGLED"],
    ["wardrobe", 700, { rounded: "both" }, { START: "ROUNDED", END: "ROUNDED" }, "ROUNDED"],
    ["wardrobe", 700, { angled: "start", rounded: "end" }, { START: "ANGLED", END: "ROUNDED" }, "ANGLED ROUNDED"],
    ["cabinet", 600, { angled: "both" }, { START: "ANGLED", END: "ANGLED" }, "ANGLED"],
    ["cabinet", 600, { rounded: "start" }, { START: "ROUNDED" }, "ROUNDED"]
  ]) {
    const [symbol] = symbolsOf({ [kind]: { ...RUN, ...more } });
    assert.ok(symbol.startsWith(`${kind.toUpperCase()}" data-shape="${shape}" transform=`), symbol.slice(0, 80));
    const points = numbers(/<path d="(M [\d. L-]+ Z)" fill="white"/.exec(symbol)[1]);
    const { outline } = cutEndsGeometry(2000, depth, ends);
    assert.equal(points.length, outline.length * 2);
    outline.forEach(({ a, d }, k) => assert.ok(Math.abs(points[2 * k] - a) < 0.1 && Math.abs(points[2 * k + 1] - d) < 0.1, shape));
  }
});

test("hangers stop where the cut starts, and nothing is drawn past it", () => {
  for (const more of [{ angled: "end" }, { angled: "both" }, { width: 800, angled: "both" }, { width: 600, angled: "both" }]) {
    const [symbol] = symbolsOf({ wardrobe: { ...RUN, ...more } });
    const width = more.width ?? 2000, side = 700 - Math.min(350, more.angled === "both" ? width / 2 : width);
    for (const [, ...at] of symbol.matchAll(/<line x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/g)) {
      const [x1, y1, x2, y2] = at.map(Number);
      for (const [a, d] of [[x1, y1], [x2, y2]]) assert.ok(a >= 0 && a <= width && d >= 0 && d <= 700 && a + d <= width + side + 0.1 && (more.angled !== "both" || d - a <= side + 0.1), `${a}, ${d}`);
    }
  }
});

test("a cut end of a worktop meets the next unit as far as it goes, and their doors no longer line up", () => {
  const [alone] = symbolsOf({ cabinet: { ...RUN, width: 1000, angled: "end" } });
  const [first] = symbolsOf({ cabinet: { ...RUN, width: 1000, angled: "end" }, "cabinet:2": { ...RUN, offset: 1500, width: 1000 } });
  assert.ok(!alone.includes('stroke="none"'));
  // Its end, 300mm of it, is open to the next worktop; the cut and the rest of its outline are drawn.
  assert.ok(first.includes('stroke="none"'));
  assert.ok(first.includes('<line x1="1000" y1="300" x2="700" y2="600"'));
  assert.ok(!/<line x1="1000" y1="0" x2="1000"/.test(first));
});

test("a piece without the keys is drawn as it was", () => {
  const [symbol] = symbolsOf({ wardrobe: RUN });
  assert.ok(!symbol.includes("data-shape"));
  assert.ok(symbol.includes('<rect x="0" y="0" width="2000" height="700"'));
});
