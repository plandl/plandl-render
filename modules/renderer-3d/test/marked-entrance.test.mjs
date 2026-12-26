// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the door marked "entrance":true is the house's
// front door: the way in walking starts at, with the doormat inside it and the Christmas garland round it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveSource } from "@plandl/core/internal";
import { buildScene, WalkWorld } from "@plandl/3d";

const MAIN = { entrance: true };
const sceneOf = (objects) => {
  const { plan } = resolveSource(JSON.stringify({ version: "1.0", ...objects }));
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error").map(({ code, message }) => [code, message]), []);
  return buildScene(plan);
};
const middle = (values) => (Math.min(...values) + Math.max(...values)) / 2;

/**
 * Where a scene says a house's front door is: its first way in, and that walking, the doormat and the garland go by the
 * same door. `house` is a building's name on a plot.
 */
const frontDoor = (scene, house) => {
  const own = house ? `${house}/` : "";
  const [first] = scene.entrances.filter(({ id }) => id.startsWith(`${own}door@`));
  const at = (x, y, reach, what) => assert.ok(Math.hypot(x - first.x, y - first.y) < reach, `${what} at ${Math.round(x)},${Math.round(y)}, the front door at ${first.x},${first.y}`);
  const spot = new WalkWorld(scene).entrance(house);
  const across = (spot.x - first.x) * first.out.y - (spot.y - first.y) * first.out.x;
  assert.ok(Math.abs(across) <= 1000 && (spot.x - first.x) * first.out.x + (spot.y - first.y) * first.out.y > 0, "you start in front of it");
  const mats = scene.solids.filter(({ kind, id }) => kind === "mat" && id.startsWith(own));
  assert.deepEqual(mats.map(({ id }) => id), [first.id.replace("door@", "mat@")]);
  at(middle(mats[0].footprint.map(({ x }) => x)), middle(mats[0].footprint.map(({ y }) => y)), 800, "the doormat");
  const garlands = scene.festive.filter(({ kind }) => kind === "door").map(({ garland: { path } }) => [middle(path.filter((_, k) => k % 3 === 0)), middle(path.filter((_, k) => k % 3 === 1))]);
  assert.equal(garlands.length, 1);
  at(...garlands[0], 600, "the garland");
  return [first.x, first.y];
};
const places = (scene) => scene.entrances.map(({ x, y }) => [x, y]);
const ranks = (scene) => scene.entrances.map(({ rank }) => rank);

/** A hall and a living room side by side, 10 x 5m, a door to the outside at the bottom of each. */
const twoDoors = (hall = {}, living = {}, between = {}) => ({
  grid: { lines_x: [4000, 10000], lines_y: [5000] },
  "room:Hall": { type: "circulation", x: [0, 1], y: [0, 1] },
  "room:Living": { type: "living", x: [1, 2], y: [0, 1] },
  "door:outside-Hall": { between: ["outside", "Hall"], side: "bottom", at: "center", width: 1000, ...hall },
  "door:outside-Living": { between: ["outside", "Living"], side: "bottom", at: "center", width: 1000, ...living },
  "door:Hall-Living": { between: ["Hall", "Living"], width: 900, ...between }
});
const HALL = [2000, 0];
const LIVING = [7000, 0];

/** A hall with a front door onto a porch at the bottom, and wider glass doors onto a terrace at the top. */
const porchAndTerrace = (front = {}, back = {}) => ({
  grid: { lines_x: [4000, 10000], lines_y: [1500, 6500, 9500] },
  "room:Hall": { type: "circulation", x: [0, 1], y: [1, 2] },
  "room:Living": { type: "living", x: [1, 2], y: [1, 2] },
  "terrace:Porch": { x: [0, 1], y: [0, 1] },
  "terrace:Terrace": { x: [0, 2], y: [2, 3] },
  "door:Terrace-Hall": { between: ["Terrace", "Hall"], at: "center", width: 1800, leaves: 2, glass: true, ...back },
  "door:Porch-Hall": { between: ["Porch", "Hall"], at: "center", width: 1000, ...front },
  "door:Hall-Living": { between: ["Hall", "Living"], width: 900 }
});
const PORCH = [2000, 1500];
const TERRACE = [2000, 6500];

test("a marked living room door comes before a hall's", () => {
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": twoDoors() })), HALL);
  const scene = sceneOf({ "plan:House": twoDoors({}, MAIN) });
  assert.deepEqual(frontDoor(scene), LIVING);
  assert.deepEqual(places(scene), [LIVING, HALL], "the hall's is next");
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": twoDoors(MAIN) })), HALL);
});

test("a marked door onto a porch comes before wider glass doors onto a terrace, and the other way round", () => {
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": porchAndTerrace() })), TERRACE, "without a mark, the first written");
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": porchAndTerrace(MAIN) })), PORCH);
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": porchAndTerrace({}, MAIN) })), TERRACE);
});

test("without a mark the ways in keep their order and their ranks", () => {
  for (const mark of [{}, { entrance: false }]) {
    const doors = sceneOf({ "plan:House": twoDoors({}, mark) });
    assert.deepEqual([places(doors), ranks(doors)], [[HALL, LIVING], [1, 0]]);
    const terraces = sceneOf({ "plan:House": porchAndTerrace(mark) });
    assert.deepEqual([places(terraces), ranks(terraces)], [[TERRACE, PORCH], [0, 0]]);
  }
});

test("the mark changes nothing but which door is the front door", () => {
  const rest = ({ entrances, festive, solids, ...scene }) => ({ ...scene, entrances: entrances.map(({ id }) => id).sort(), festive: festive.filter(({ kind }) => kind !== "door"), solids: solids.filter(({ kind }) => kind !== "mat") });
  assert.deepEqual(rest(sceneOf({ "plan:House": twoDoors({}, MAIN) })), rest(sceneOf({ "plan:House": twoDoors() })));
});

test("a marked door that is no way in changes nothing: between two rooms, or upstairs", () => {
  assert.deepEqual(sceneOf({ "plan:House": twoDoors({}, {}, MAIN) }), sceneOf({ "plan:House": twoDoors() }));
  const storeys = (living, balcony) => {
    const { grid, ...ground } = twoDoors({}, living);
    return {
      grid: { ...grid, lines_y: [5000, 7000] },
      "storey:Ground": { level: 0, ...ground, "stair:Up": { x: [0, 1], y: [1, 2], up: "right" }, "door:Hall-Up": { between: ["Hall", "Up"], width: 900 } },
      "storey:Upper": {
        level: 1,
        "room:Loft": { type: "living", x: [1, 2], y: [0, 1] },
        "terrace:Balcony": { x: [0, 1], y: [0, 1] },
        "door:Loft-Balcony": { between: ["Loft", "Balcony"], width: 900, ...balcony }
      }
    };
  };
  const plain = sceneOf({ "plan:House": storeys() });
  assert.deepEqual(sceneOf({ "plan:House": storeys({}, MAIN) }), plain);
  assert.deepEqual(frontDoor(plain), HALL);
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": storeys(MAIN) })), LIVING, "on the ground storey it counts");
});

test("a marked door into a garage is the front door too", () => {
  const plan = (door) => ({
    grid: { lines_x: [4000, 10000], lines_y: [6000] },
    "room:Hall": { type: "circulation", x: [0, 1], y: [0, 1] },
    "room:Garage": { type: "garage", x: [1, 2], y: [0, 1], "door:1": { wall: "bottom", offset: 500, width: 1000, ...door }, "door:2": { wall: "top", offset: 1500, width: 2500, type: "sectional" } },
    "door:outside-Hall": { between: ["outside", "Hall"], side: "bottom", at: "center", width: 1000 },
    "door:Hall-Garage": { between: ["Hall", "Garage"], width: 900 }
  });
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": plan() })), HALL);
  assert.deepEqual(frontDoor(sceneOf({ "plan:House": plan(MAIN) })), [5050, 0]);
});

test("on a plot the mark counts for more than a path to another door, and the plot's gate still comes first", () => {
  const lot = (plan, to) => sceneOf({
    "plot:Lot": {
      points: [[0, 0], [30000, 0], [30000, 30000], [0, 30000]],
      "gate:Front": { edge: 1 },
      "building:House": { plan: "House", at: [9000, 9000] },
      "path:Walk": { from: "Front", to }
    },
    "plan:House": plan
  });
  // "at" places the outside of the house's walls, 350mm out from its first grid lines.
  const moved = ([x, y]) => [x + 9350, y + 9350];
  // The path goes to the terrace, not to the marked door on the porch.
  for (const to of ["House.Terrace", "House"]) {
    const scene = lot(porchAndTerrace(MAIN), to);
    assert.deepEqual(frontDoor(scene, "House"), moved(PORCH), `a path to ${to}`);
    const [gate, ...doors] = scene.entrances;
    assert.match(gate.id, /^gate@/);
    assert.ok(doors.every(({ rank }) => rank < gate.rank));
    const spot = new WalkWorld(scene).entrance();
    assert.deepEqual([spot.house, spot.x], [undefined, gate.x], "outside, at the gate");
  }
  assert.deepEqual(frontDoor(lot(porchAndTerrace(), "House.Terrace"), "House"), moved(TERRACE));
  // A gate no path starts at is before a marked door as well.
  const site = sceneOf({
    "plot:Lot": { points: [[0, 0], [30000, 0], [30000, 30000], [0, 30000]], "gate:Front": { edge: 1, offset: 5000 }, "building:House": { plan: "House", at: [9000, 9000] } },
    "plan:House": twoDoors({}, MAIN)
  });
  assert.match(site.entrances[0].id, /^gate@/);
  assert.ok(site.entrances[0].rank > site.entrances[1].rank);
  assert.deepEqual(frontDoor(site, "House"), moved(LIVING));
});
