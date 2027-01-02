import type { WallSide } from "@plandl/core";
import type { GroundBox, SceneApartment } from "./apartment.js";
import type { StyleName } from "./styles.js";

// The city outside an apartment's windows: where its buildings, streets, trees, lamps and cars stand, as plain data, with
// no three.js here. It is made up, the same for the same apartment, and says nothing about where the apartment really is.
// It is laid out in a frame of its own, metres: the apartment in the middle with the side it has the most daylight from
// towards -y, where a street runs along the building, and the street's pavement at height 0. Blocks fill a grid of streets
// on the sides the apartment looks out to; on the others its own building goes on, or stands where its corridor is.

/** A storey of the city's buildings, m. */
export const CITY_STOREY = 3.1;
/** A street from wall to wall of pavement, and its carriageway from and to, m; a cross street's half widths. */
export const STREET = { wide: 22, from: 4.5, to: 17.5, crossWalk: 8.8, crossRoad: 5 } as const;
/** How far the apartment's building stands from the street, m. */
const SETBACK = 5;
/** The least a block and a street are together, across and deep, m. */
const PITCH = { x: 70, y: 62 } as const;
/** How far the city goes, m: further the higher it is looked down on, to where the haze hides it. */
const REACH = { least: 480, most: 1300, forHeight: 1.6 } as const;
/** How far the trees, the lamps and the cars go along a street, in blocks either way. */
const ALONG = 3;
/** How far apart a street's lamps are, m. */
export const LAMPS_APART = 22;
/** Where the first lamp is from the end of its row, m. */
const FIRST_LAMP = 4;
/** How far the building goes on past an apartment with no window on that side, and behind its corridor, m. */
const WING = 24;
const BEHIND = 7;
/** How many storeys there are over the apartment in its own building. */
const STOREYS_OVER = 3;
/** The apartment's floor over the floor of its storey in the city's buildings, m. */
const FLOOR = 0.15;

/** A block of building: its middle on the ground, its foot and its size, m. */
export interface CityBox {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Which of its style's colours it has, and how light of it, 0 to 1. */
  hue: number;
  tone: number;
  /** Which windows it has; 0 for none: a chimney, a lift's housing, a balcony. */
  seed: number;
}

/** A pitched roof over a building: its eaves' middle and size, its ridge along x or y. */
export interface CityRoof extends Omit<CityBox, "seed"> {
  ridge: "x" | "y";
}

export interface CityTree {
  x: number;
  y: number;
  h: number;
  hue: number;
}

/** A car on its way along a street, or parked with a speed of 0. */
export interface CityCar {
  x: number;
  y: number;
  along: "x" | "y";
  /** Towards higher x or y, or lower. */
  way: 1 | -1;
  speed: number;
  hue: number;
}

export interface CityPlan {
  /** Where the frame's middle is in the model, m, and how far it is turned anticlockwise, radians. */
  at: { x: number; y: number };
  turn: number;
  /** The street's height in the model, m. */
  base: number;
  /** A block with its streets; the middle of a cross street, and the line the blocks along the first street begin at. */
  pitch: { x: number; y: number };
  street: { x: number; y: number };
  /** How far the city goes, m. */
  reach: number;
  /** A lamp of a street that runs along x, and of one along y, by that coordinate: the others are LAMPS_APART from it. */
  lampRow: { x: number; y: number };
  buildings: CityBox[];
  roofs: CityRoof[];
  /** A church's or a tower's spire: its foot and how high and wide it is. */
  spires: Array<{ x: number; y: number; z: number; h: number; r: number }>;
  trees: CityTree[];
  /** Street lamps, and which way each leans. */
  lamps: Array<{ x: number; y: number; dx: number; dy: number }>;
  cars: CityCar[];
  /** How far a car goes before it is back where it was, m. */
  loop: number;
  /** The sides the apartment looks out to, unit vectors in this frame. */
  views: Array<{ x: number; y: number }>;
}

/** How a style's city is built: storeys near and far, how wide a house is, and what is on top. */
interface Character {
  near: readonly [number, number];
  far: readonly [number, number];
  width: readonly [number, number];
  top: "flat" | "stepped" | "pitched";
}

const CHARACTERS: Record<StyleName, Character> = {
  modern: { near: [5, 9], far: [6, 24], width: [13, 26], top: "flat" },
  "art-deco": { near: [5, 8], far: [7, 26], width: [13, 26], top: "stepped" },
  country: { near: [3, 5], far: [3, 5], width: [8, 14], top: "pitched" }
};

/** The quarter turns, anticlockwise, that bring a side of the plan to the front (-y). */
const TURNS: Record<WallSide, number> = { BOTTOM: 0, RIGHT: -1, TOP: 2, LEFT: 1 };
const AROUND: readonly WallSide[] = ["BOTTOM", "RIGHT", "TOP", "LEFT"];

/** A rectangle less others, as rectangles. */
function without(box: GroundBox, others: readonly GroundBox[]): GroundBox[] {
  return others.reduce((left, cut) => left.flatMap((piece) => {
    const [minX, maxX] = [Math.max(piece.minX, cut.minX), Math.min(piece.maxX, cut.maxX)];
    const [minY, maxY] = [Math.max(piece.minY, cut.minY), Math.min(piece.maxY, cut.maxY)];
    if (maxX - minX < 0.01 || maxY - minY < 0.01) return [piece];
    return [
      { ...piece, maxX: minX }, { ...piece, minX: maxX },
      { minX, maxX, minY: piece.minY, maxY: minY }, { minX, maxX, minY: maxY, maxY: piece.maxY }
    ].filter((part) => part.maxX - part.minX > 0.01 && part.maxY - part.minY > 0.01);
  }), [box]);
}

/** The city round an apartment, in a style. */
export function cityPlan(apartment: SceneApartment, style: StyleName): CityPlan {
  const character = CHARACTERS[style];
  const { level, bounds } = apartment;
  let seed = 7;
  const random = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const between = ([low, high]: readonly [number, number]): number => low + random() * (high - low);

  // The side with the most daylight to the front; without any, the one away from the corridor.
  const at = { x: (bounds.minX + bounds.maxX) / 2000, y: (bounds.minY + bounds.maxY) / 2000 };
  const corridor = apartment.corridors[0];
  const away: WallSide = !corridor ? "BOTTOM" : corridor.maxY > bounds.maxY + 1000 ? "BOTTOM" : corridor.minY < bounds.minY - 1000 ? "TOP" : corridor.maxX > bounds.maxX + 1000 ? "LEFT" : "RIGHT";
  const front = apartment.open[0] ?? away;
  const quarter = TURNS[front];
  const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][(quarter + 4) % 4] as [number, number];
  /** A rectangle of the plan in the city's frame: turned so that the front side is towards -y. */
  const local = ({ minX, minY, maxX, maxY }: GroundBox): GroundBox => {
    const corners = [[minX, minY], [maxX, maxY]].map(([x, y]) => [x! / 1000 - at.x, y! / 1000 - at.y] as const).map(([x, y]) => [x * cos - y * sin, x * sin + y * cos] as const);
    const [[ax, ay], [bx, by]] = corners as [readonly [number, number], readonly [number, number]];
    return { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minY: Math.min(ay, by), maxY: Math.max(ay, by) };
  };
  const facing = (side: WallSide): WallSide => AROUND[(AROUND.indexOf(side) + quarter + 4) % 4]!;
  const open = new Set<WallSide>([...apartment.open.map(facing), "BOTTOM"]);

  const own = local(bounds);
  const corridors = apartment.corridors.map(local);
  const base = -level * CITY_STOREY - FLOOR;
  const reached = Math.min(REACH.most, REACH.least - base * REACH.forHeight);
  // The apartment's own building: on past it where it has no window, over its corridor and the homes behind that.
  const reach = (side: WallSide): number => {
    const edge = { LEFT: -Math.min(...corridors.map((box) => box.minX), own.minX), RIGHT: Math.max(...corridors.map((box) => box.maxX), own.maxX), TOP: Math.max(...corridors.map((box) => box.maxY), own.maxY), BOTTOM: -own.minY }[side];
    const mine = { LEFT: -own.minX, RIGHT: own.maxX, TOP: own.maxY, BOTTOM: -own.minY }[side];
    return open.has(side) ? mine : side === "TOP" ? edge + BEHIND : Math.max(mine + WING, edge + BEHIND);
  };
  const building: GroundBox = { minX: -reach("LEFT"), maxX: reach("RIGHT"), minY: own.minY, maxY: reach("TOP") };

  const wide = building.maxX - building.minX;
  const deep = building.maxY - building.minY;
  const pitch = {
    x: Math.max(PITCH.x, open.has("LEFT") || open.has("RIGHT") ? wide + 2 * SETBACK + 2 * STREET.crossWalk : 0),
    y: Math.max(PITCH.y, deep + SETBACK + (open.has("TOP") ? 16 : SETBACK) + STREET.wide)
  };
  const street = {
    x: open.has("LEFT") ? building.minX - SETBACK - STREET.crossWalk : open.has("RIGHT") ? building.maxX + SETBACK + STREET.crossWalk - pitch.x : 14 - pitch.x / 2,
    y: building.minY - SETBACK
  };

  const buildings: CityBox[] = [];
  const roofs: CityRoof[] = [];
  const spires: CityPlan["spires"] = [];
  const put = (x: number, y: number, w: number, d: number, h: number, z = 0, windows = 0, hue = random(), tone = random()): void =>
    void buildings.push({ x, y, z, w, d, h, hue, tone, seed: windows });

  // Its own building: what is under and over the apartment and its corridor, and what goes on beside them.
  const ownHue = 0.01;
  const height = Math.max(level + STOREYS_OVER, 4) * CITY_STOREY + 1.2;
  const rect = (box: GroundBox, h: number, z: number, windows = 5): void =>
    put((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, box.maxX - box.minX, box.maxY - box.minY, h, z, windows, ownHue, 0.5);
  const rooms = apartment.rooms.map(local);
  for (const piece of without(building, [own, ...corridors])) rect(piece, height, 0);
  rooms.forEach((room, index) => {
    for (const piece of without(room, rooms.slice(0, index))) {
      if (level > 0) rect(piece, level * CITY_STOREY - 0.2, 0);
      const over = apartment.top / 1000 - base + 0.02;
      if (height - over > 1) rect(piece, height - over, over);
    }
  });
  // The neighbours' balconies, on the storeys near the apartment's.
  if (style !== "country") {
    for (const [side, edge] of [["LEFT", building.minX], ["RIGHT", building.maxX]] as const) {
      if (open.has(side)) continue;
      const way = side === "LEFT" ? -1 : 1;
      const start = side === "LEFT" ? own.minX : own.maxX;
      for (let x = start + way * 6; Math.abs(x - start) + 2 < Math.abs(edge - start); x += way * 8.2) {
        for (let storey = Math.max(1, level - 4); storey <= level + STOREYS_OVER - 1; storey += 1) put(x, building.minY - 0.6, 3.4, 1.2, 1.15, storey * CITY_STOREY - 0.1, 0, ownHue, 0.62);
      }
    }
  }

  /** One of the city's buildings. */
  const house = (x: number, y: number, w: number, d: number, storeys: number): void => {
    const [hue, tone, windows] = [random(), random(), 1 + random() * 90];
    const h = storeys * CITY_STOREY + 1.2;
    if (character.top === "pitched") {
      put(x, y, w, d, h, 0, windows, hue, tone);
      const rise = (Math.min(w, d) / 2) * (0.85 + random() * 0.3);
      const ridge = w < d ? "y" : "x";
      roofs.push({ x, y, z: h, w: w + (ridge === "x" ? 0.5 : 0.9), d: d + (ridge === "x" ? 0.9 : 0.5), h: rise, ridge, hue: random(), tone: random() });
      if (random() < 0.8) put(x + w * (ridge === "x" ? 0.3 : 0.2), y + d * (ridge === "x" ? 0.2 : 0.3), 0.9, 0.9, rise * 0.75 + 1.1, h, 0, -1);
      return;
    }
    if (character.top === "stepped" && storeys > 7) {
      const first = Math.round(storeys * 0.55);
      const second = Math.round(storeys * 0.28);
      const last = Math.max(2, storeys - first - second);
      put(x, y, w, d, first * CITY_STOREY + 1.2, 0, windows, hue, tone);
      put(x, y, w * 0.74, d * 0.74, second * CITY_STOREY + 1, first * CITY_STOREY, windows, hue, tone);
      put(x, y, w * 0.48, d * 0.48, last * CITY_STOREY + 1, (first + second) * CITY_STOREY, windows, hue, tone);
      spires.push({ x, y, z: (first + second + last) * CITY_STOREY, h: 9, r: 1.3 });
      return;
    }
    put(x, y, w, d, h, 0, windows, hue, tone);
    put(x + w * 0.15, y - d * 0.1, w * 0.3, d * 0.3, 2.6, h, 0, -2);
  };

  const trees: CityTree[] = [];
  const tree = (x: number, y: number): void => void trees.push({ x, y, h: 5.5 + random() * 3.5, hue: random() });
  const seen = (x: number, y: number): boolean => y < own.minY || (open.has("LEFT") && x < own.minX) || (open.has("RIGHT") && x > own.maxX) || (open.has("TOP") && y > own.maxY);
  // Blocks, each two rows of houses back to back: block (0, -1) is the apartment's own.
  const blockWide = pitch.x - 2 * STREET.crossWalk;
  const blockDeep = pitch.y - STREET.wide;
  const parks = new Set(["1:1", "-3:0", "2:-3", "-2:-3"]);
  let church = style === "country";
  const across = Math.ceil(reached / pitch.x);
  const back = Math.ceil(reached / pitch.y);
  for (let j = -back; j < back; j += 1) {
    for (let i = -across; i <= across; i += 1) {
      if (i === 0 && j === -1) continue;
      const x = street.x + (i + 0.5) * pitch.x;
      const top = street.y - STREET.wide - j * pitch.y;
      const y = top - blockDeep / 2;
      if (!seen(x, y) || Math.hypot(x, y) > reached) continue;
      // Hidden behind the apartment's own building where that goes on.
      if (j === -1 && ((i < 0 && !open.has("LEFT")) || (i > 0 && !open.has("RIGHT")))) continue;
      const far = (j < 0 ? -1 - j : j) + Math.abs(i) * 0.6;
      if (parks.has(`${i}:${j}`)) {
        for (let k = 0; k < 26; k += 1) tree(x + (random() - 0.5) * blockWide * 0.84, y + (random() - 0.5) * blockDeep * 0.84);
        continue;
      }
      if (church && j === 1 && i === -1) {
        put(x, y + 4, 7, 7, 27, 0, 0, 0.1, 0.5);
        put(x + 12, y + 4, 18, 11, 11, 0, 0, 0.1, 0.5);
        roofs.push({ x: x + 12, y: y + 4, z: 11, w: 18.5, d: 12, h: 7, ridge: "x", hue: 0.9, tone: 0.5 });
        spires.push({ x, y: y + 4, z: 27, h: 18, r: 5.2 });
        church = false;
        for (let k = 0; k < 10; k += 1) tree(x + (random() - 0.5) * blockWide * 0.8, y - 12 - random() * 6);
        continue;
      }
      for (const row of [0, 1]) {
        for (let along = -blockWide / 2; along < blockWide / 2 - 6;) {
          const width = Math.min(between(character.width), blockWide / 2 - along);
          if (width < 6) break;
          const depth = blockDeep * 0.38 + random() * 2;
          const [low, high] = far < 2 ? character.near : character.far;
          const share = far >= 2 && character.top !== "pitched" ? random() ** 2.4 : random();
          house(x + along + width / 2, row ? top - blockDeep + depth / 2 : top - depth / 2, width - (character.top === "pitched" ? 0.02 : 0.3), depth, Math.round(low + share * (high - low)));
          along += width;
        }
      }
    }
  }

  // Trees, lamps and cars along the streets nearest the apartment, on the sides it looks out to.
  const lamps: CityPlan["lamps"] = [];
  const cars: CityCar[] = [];
  const loop = 400;
  const along = (axis: "x" | "y", middle: number, half: number, walk: number, from: number, to: number, near: boolean): void => {
    const spot = (a: number, c: number): { x: number; y: number } => (axis === "x" ? { x: a, y: c } : { x: c, y: a });
    const start = axis === "x" ? street.x : street.y;
    const period = axis === "x" ? pitch.x : pitch.y;
    /** Whether a place along the street is in a crossing. */
    const crossing = (a: number): boolean => {
      const past = (((a - start) % period) + period) % period;
      return axis === "x" ? past < 9.5 || past > period - 9.5 : past > period - STREET.wide - 1;
    };
    for (let a = from; a < to; a += 9.5) {
      for (const way of [-1, 1]) if (!crossing(a) && random() < 0.8) { const { x, y } = spot(a + (way > 0 ? 3 : 0), middle + way * (walk - 2)); tree(x, y); }
    }
    for (let a = from + FIRST_LAMP; a < to; a += LAMPS_APART) {
      for (const way of [-1, 1]) if (!crossing(a)) lamps.push({ ...spot(a, middle + way * (half + 0.9)), dx: axis === "x" ? 0 : -way, dy: axis === "x" ? -way : 0 });
    }
    const lane = half > 6 ? 3 : 1.8;
    for (let k = 0; k < 16; k += 1) {
      const way = k % 2 === 0 ? 1 : -1;
      // On the right of the road.
      const side = axis === "x" ? -way : way;
      cars.push({ ...spot(random() * loop - loop / 2, middle + side * lane), along: axis, way, speed: 7 + random() * 5, hue: random() });
    }
    if (near) {
      for (let a = from + 30; a < to - 30; a += 6) {
        for (const side of [-1, 1]) if (half > 6 && !crossing(a) && !crossing(a + 5) && random() < 0.55) cars.push({ ...spot(a + random(), middle + side * (half - 1)), along: axis, way: (axis === "x" ? -side : side) as 1 | -1, speed: 0, hue: random() });
      }
    }
  };
  const half = (STREET.to - STREET.from) / 2;
  for (let k = 0; k < 3; k += 1) along("x", street.y - STREET.wide / 2 - k * pitch.y, half, STREET.wide / 2, -pitch.x * ALONG, pitch.x * ALONG, k === 0);
  if (open.has("TOP")) for (let k = 1; k < 3; k += 1) along("x", street.y - STREET.wide / 2 + k * pitch.y, half, STREET.wide / 2, -pitch.x * ALONG, pitch.x * ALONG, k === 1);
  for (const [side, first, way] of [["LEFT", 0, -1], ["RIGHT", 1, 1]] as const) {
    if (open.has(side)) for (let k = 0; k < 2; k += 1) along("y", street.x + (first + way * k) * pitch.x, STREET.crossRoad, STREET.crossWalk, -pitch.y * ALONG, pitch.y * ALONG, false);
  }
  // The yard behind its building, and beside it.
  if (open.has("TOP")) for (let k = 0; k < 7; k += 1) tree(building.minX + random() * Math.max(20, wide), building.maxY + 6 + random() * Math.max(2, street.y + blockDeep - building.maxY - 9));

  return {
    at, turn: (quarter * Math.PI) / 2, base, pitch, street, reach: reached, lampRow: { x: -pitch.x * ALONG + FIRST_LAMP, y: -pitch.y * ALONG + FIRST_LAMP }, buildings, roofs, spires, trees, lamps, cars, loop,
    views: [...open].map((side) => ({ BOTTOM: { x: 0, y: -1 }, TOP: { x: 0, y: 1 }, LEFT: { x: -1, y: 0 }, RIGHT: { x: 1, y: 0 } })[side])
  };
}
