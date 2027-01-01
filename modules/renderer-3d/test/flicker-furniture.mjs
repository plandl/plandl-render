// Every kind of furniture in its shapes and sizes, a room for each, for the tests that look for flicker in it.
import { FURNITURE_DEFAULT_WIDTHS } from "@plandl/core";

/** What is not in a room: it grows or stands outside, in the gardens of the test plans. */
export const OUTDOORS = ["TREE", "BUSH", "FLOWERS", "POOL", "LOUNGER", "BARBECUE", "CAR"];

const sizes = (widths, rest = {}) => widths.map((width) => ({ width, ...rest }));
/** The ways each kind is made; a kind that is not here is made as wide as it is by default, and a half wider. */
const WAYS = {
  bed: [...sizes([900, 1400, 1600, 1800]), { width: 1600, nightstands: "both" }, { width: 900, nightstands: "end" }, { width: 1800, foot_bench: true }],
  cot: sizes([1250, 1450]),
  desk: [
    ...sizes([900, 1200, 1600, 2000]),
    { width: 1600, depth: 800 },
    ...sizes([1200, 1600], { shape: "curved" }),
    ...sizes([1000, 1400], { corner: "start" }),
    { width: 1400, corner: "end" },
    ...sizes([1400, 1800], { corner: "start", return: 1400 }),
    { width: 1600, corner: "end", return: 1200 },
    ...sizes([800, 1000, 1200], { type: "vanity" })
  ],
  cabinet: [...sizes([300, 450, 600, 1200, 2400]), ...sizes([900, 1050], { corner: "start" }), { width: 900, corner: "end" }, { width: 1200, angled: "end" }, { width: 1200, rounded: "start" }],
  wall_cabinet: sizes([300, 600, 1000, 1800]),
  sink: [...sizes([450, 600, 800, 1000]), { width: 900, corner: "start" }, { width: 900, corner: "end" }],
  oven: sizes([600, 900]),
  cooktop: sizes([300, 600, 900]),
  hood: sizes([600, 900]),
  mirror: [...sizes([500, 900]), { width: 500, tall: true }, { width: 900, tall: true }],
  sofa: [
    ...sizes([1500, 2000, 2600]),
    ...sizes([2400, 3000], { corner: "start" }),
    { width: 2800, corner: "end" },
    { width: 2600, chaise: "start" },
    { width: 2800, chaise: "end" }
  ],
  tv_stand: sizes([1000, 1600, 2000]),
  table: [
    { width: 1200, chairs: ["front", "back"] },
    { width: 1600, chairs: ["front", "back", "start", "end"] },
    { width: 2200, depth: 1000, flowers: true },
    ...sizes([900, 1300], { depth: undefined, shape: "round" }),
    { width: 2000, shape: "oval" },
    { width: 1100, depth: 600, type: "coffee" },
    { width: 900, depth: 900, type: "coffee", shape: "round", flowers: true }
  ],
  island: [...sizes([1200, 1800]), { width: 1800, stools: "front" }],
  toilet: [...sizes([380, 500]), { width: 600, type: "squat" }],
  bidet: [...sizes([360]), { width: 360, type: "wall_hung" }, { width: 360, type: "wall_hung", boxed: true }],
  shower: [
    ...sizes([800, 900, 1000, 1200, 1600]),
    { width: 1200, depth: 800 },
    ...["quadrant", "pentagon", "corner_entry"].flatMap((shape) => [
      { width: 900, shape, corner: "start" },
      { width: 1000, depth: 1000, shape, corner: "end" }
    ]),
    { width: 1400, shape: "walk_in", entry: "start" }
  ],
  bathtub: [...sizes([1500, 1700, 1800]), { width: 1400, depth: 1400, shape: "quadrant", corner: "start" }, { width: 1400, depth: 1400, shape: "pentagon", corner: "end" }],
  wardrobe: [...sizes([600, 900, 1200, 1600, 2400, 3000]), { width: 1600, angled: "end" }, { width: 1600, rounded: "start" }],
  hooks: sizes([400, 900, 1500]),
  shoe_bench: sizes([600, 1000, 1400]),
  bench: [...sizes([1200, 2000]), { width: 1800, depth: 1200, tiers: 2 }],
  fireplace: [...sizes([1000, 1500]), { width: 1100, corner: "end" }, { width: 600, depth: 450, padding: 450, type: "freestanding" }],
  plant: ["leafy", "palm", "upright", "flowering"].map((type) => ({ width: 600, type })),
  planter: sizes([600, 900, 1500])
};
const ROOMS = { sink: "kitchen", oven: "kitchen", cooktop: "kitchen", hood: "kitchen", island: "kitchen", toilet: "bathroom", bidet: "bathroom", shower: "bathroom", bathtub: "bathroom", heater: "sauna", bench: "sauna" };

/** A house with a room for each of these pieces of furniture, four and a half metres square, six in a row. */
function house(pieces) {
  const rows = Math.ceil(pieces.length / 6);
  const plan = { grid: { lines_x: [1, 2, 3, 4, 5, 6].map((i) => i * 4500), lines_y: Array.from({ length: rows }, (_, i) => (i + 1) * 4500) } };
  pieces.forEach(([kind, way, type], i) => {
    const [x, y] = [i % 6, Math.floor(i / 6)];
    const { corner, chaise } = way;
    // The room is 4400 mm wide between its walls.
    const offset = corner === "end" ? 4400 - way.width : corner ? 0 : chaise ? 400 : 700;
    plan[`room:R${i}`] = { type, x: [x, x + 1], y: [y, y + 1], [kind]: { wall: "top", offset, ...way } };
  });
  return { version: "1.0", "plan:House": plan };
}

/** Every kind in each of the ways it is made: the kind, how it is made, and the type of room it stands in. */
export function pieces() {
  const all = Object.keys(FURNITURE_DEFAULT_WIDTHS)
    .filter((type) => !OUTDOORS.includes(type))
    .flatMap((type) => {
      const kind = type.toLowerCase();
      const width = FURNITURE_DEFAULT_WIDTHS[type];
      const ways = WAYS[kind] ?? sizes([width, Math.round(width * 1.5)]);
      // A basin and a kitchen's sink are drawn each in its own way.
      const rooms = kind === "sink" ? ["kitchen", "bathroom"] : [ROOMS[kind] ?? "living"];
      return rooms.flatMap((room) => ways.map((way) => [kind, way, room]));
    });
  const basins = [{ width: 400, shape: "quadrant", corner: "start" }, { width: 500, depth: 450, shape: "pentagon", corner: "end" }].map((way) => ["sink", way, "bathroom"]);
  return [...all, ...basins];
}

/** The houses all of it stands in. */
export function furnished() {
  const all = pieces();
  return Array.from({ length: Math.ceil(all.length / 36) }, (_, i) => house(all.slice(i * 36, (i + 1) * 36)));
}
