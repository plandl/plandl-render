// Finds what flickers in the 3D view: two faces that look different, face the same way and lie in one plane, or closer
// than the depth buffer tells apart, so that the graphics card shows now the one and now the other. The tests of the
// furniture and of the whole plans (flicker-*.test.mjs) share it.

// The depth buffer has 24 bits. With the camera's near plane `near` m off, two depths next to each other are
// z² / (near · 2^24) apart z m away, and as each of two faces is rounded on its own, they need two such steps between them
// (in Chrome wrong pixels show under a step and a half, and none from two on). The near plane comes no closer than
// 0.05 m, and moves out as the camera leaves the house (near.ts), so that is reached by somebody standing in the model:
const NEAR = 0.05;
/** How far apart two faces must be to be told apart `z` m away, mm. */
export const apart = (z) => (2 * 1000 * z * z) / (NEAR * 2 ** 24);
/** From how far off, m, two faces `gap` mm apart begin to flicker. */
const from = (gap) => Math.sqrt((gap * NEAR * 2 ** 24) / 2000);
/** Across the largest room, 20 m, and across a garden, 30 m, mm: 0.95 and 2.15. */
export const INDOORS = apart(20);
export const OUTDOORS = apart(30);
/** What a pixel is across, mm, for each metre it is away, in a window 900 pixels high at the camera's 40°. */
const PIXEL = (2 * 1000 * Math.tan(Math.PI / 9)) / 900;
/** A strip narrower than this part of a pixel does not show. */
const SHOWS = 0.25;

const DEG = Math.PI / 180;
/** An underside is only seen from under it, and nobody looks up from lower than this over a floor, mm. */
const EYES = 1200;

/** The faces of a scene, mm, each of one owner: what it is part of, what it looks like and when it is drawn. */
export class Faces {
  /** Nine numbers a triangle. */
  points = [];
  owners = [];

  /**
   * Adds triangles, metres as the viewer draws them. `owner`: `id` and `part` say what they are of, for the message; `look` names its material and `paint`
   * tells what looks different; `storey` and `ceiling` when they are drawn (cut.ts), `state` "open" or "shut" for a
   * door's in that state only; `clear` for a material that writes no depth, `offset` for one drawn with a polygon offset,
   * `plant` for leaves, which are a jumble by nature and left out;
   * `body` is the solid or the part it closes up with others.
   */
  add(positions, owner, from = 0, to = positions.length) {
    if (owner.plant) return;
    for (let i = from; i < to; i += 9) {
      const p = [];
      for (let k = 0; k < 9; k += 1) p.push(positions[i + k] * 1000);
      const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
      const vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-3) continue;
      this.points.push(...p);
      this.owners.push(owner);
    }
  }
}

/** A box tree over triangles: which lie near a box, and what a ray meets. */
class Tree {
  constructor(points) {
    const count = points.length / 9;
    this.points = points;
    this.boxes = new Float64Array(count * 6);
    this.order = new Uint32Array(count);
    this.nodes = [];
    for (let t = 0; t < count; t += 1) {
      this.order[t] = t;
      for (let k = 0; k < 3; k += 1) {
        const a = points[t * 9 + k], b = points[t * 9 + 3 + k], c = points[t * 9 + 6 + k];
        this.boxes[t * 6 + k] = Math.min(a, b, c);
        this.boxes[t * 6 + 3 + k] = Math.max(a, b, c);
      }
    }
    if (count > 0) this.split(0, count);
  }

  /** A tree over some of the triangles. */
  of(triangles) {
    const tree = Object.assign(Object.create(Tree.prototype), { points: this.points, boxes: this.boxes, order: triangles, nodes: [] });
    if (triangles.length) tree.split(0, triangles.length);
    return tree;
  }

  split(from, to) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const { boxes, order } = this;
    for (let i = from; i < to; i += 1) {
      const at = order[i] * 6;
      for (let k = 0; k < 3; k += 1) {
        if (boxes[at + k] < box[k]) box[k] = boxes[at + k];
        if (boxes[at + 3 + k] > box[3 + k]) box[3 + k] = boxes[at + 3 + k];
      }
    }
    const node = { box, from, to, left: undefined, right: undefined };
    this.nodes.push(node);
    if (to - from <= 6) return node;
    const spans = [box[3] - box[0], box[4] - box[1], box[5] - box[2]];
    const axis = spans.indexOf(Math.max(...spans));
    // Those before the middle first; by number where that leaves one side all but empty.
    const middle = box[axis] + box[axis + 3];
    let half = from;
    for (let i = from; i < to; i += 1) {
      const t = order[i];
      if (boxes[t * 6 + axis] + boxes[t * 6 + 3 + axis] >= middle) continue;
      order[i] = order[half];
      order[half] = t;
      half += 1;
    }
    if (half - from < (to - from) / 16 || to - half < (to - from) / 16) {
      order.subarray(from, to).sort((p, q) => boxes[p * 6 + axis] + boxes[p * 6 + 3 + axis] - boxes[q * 6 + axis] - boxes[q * 6 + 3 + axis]);
      half = (from + to) >> 1;
    }
    node.left = this.split(from, half);
    node.right = this.split(half, to);
    return node;
  }

  /** The triangles whose boxes come within `reach` of triangle `t`'s, of those after `after`. */
  near(t, reach, after, found) {
    const { boxes, order } = this;
    if (!order.length) return;
    const at = t * 6;
    const low = [boxes[at] - reach, boxes[at + 1] - reach, boxes[at + 2] - reach];
    const high = [boxes[at + 3] + reach, boxes[at + 4] + reach, boxes[at + 5] + reach];
    const stack = [this.nodes[0]];
    while (stack.length) {
      const { box, left, right, from, to } = stack.pop();
      if (box[0] > high[0] || box[3] < low[0] || box[1] > high[1] || box[4] < low[1] || box[2] > high[2] || box[5] < low[2]) continue;
      if (left) {
        stack.push(left, right);
        continue;
      }
      for (let i = from; i < to; i += 1) {
        const o = order[i], b = o * 6;
        if (o <= after || boxes[b] > high[0] || boxes[b + 3] < low[0] || boxes[b + 1] > high[1] || boxes[b + 4] < low[1] || boxes[b + 2] > high[2] || boxes[b + 5] < low[2]) continue;
        found(o);
      }
    }
  }

  /**
   * Everything a ray from (x, y, z) along (dx, dy, dz) meets: `found(triangle, distance, leaving)`, which may return how far
   * to look on.
   */
  ray(x, y, z, dx, dy, dz, found) {
    const { points, order } = this;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    const stack = [this.nodes[0]];
    let reach = Infinity;
    while (stack.length) {
      const { box, left, right, from, to } = stack.pop();
      const x0 = (box[0] - x) * ix, x1 = (box[3] - x) * ix;
      const y0 = (box[1] - y) * iy, y1 = (box[4] - y) * iy;
      const z0 = (box[2] - z) * iz, z1 = (box[5] - z) * iz;
      const enter = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1));
      const leave = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
      if (leave < 0 || enter > leave || enter > reach) continue;
      if (left) {
        // The nearer half first.
        const ahead = (dx * (right.box[0] - left.box[0] + right.box[3] - left.box[3]) + dy * (right.box[1] - left.box[1] + right.box[4] - left.box[4]) + dz * (right.box[2] - left.box[2] + right.box[5] - left.box[5])) > 0;
        if (ahead) stack.push(right, left);
        else stack.push(left, right);
        continue;
      }
      for (let i = from; i < to; i += 1) {
        const p = order[i] * 9;
        const e1x = points[p + 3] - points[p], e1y = points[p + 4] - points[p + 1], e1z = points[p + 5] - points[p + 2];
        const e2x = points[p + 6] - points[p], e2y = points[p + 7] - points[p + 1], e2z = points[p + 8] - points[p + 2];
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-9) continue;
        const sx = x - points[p], sy = y - points[p + 1], sz = z - points[p + 2];
        const u = (sx * hx + sy * hy + sz * hz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const distance = (e2x * qx + e2y * qy + e2z * qz) / det;
        // A front face turns against the ray: the determinant is positive then.
        if (distance > 0) reach = found(order[i], distance, det < 0) ?? reach;
      }
    }
  }
}

/** The part of a convex polygon (points [u, v, gap]) where `value` of a point is at least 0. */
function clip(polygon, value) {
  const kept = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length];
    const a = value(p), b = value(q);
    if (a >= 0) kept.push(p);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      kept.push(p.map((x, k) => x + (q[k] - x) * t));
    }
  }
  return kept;
}

function measure(polygon) {
  let area = 0, round = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [x, y] = polygon[i], [u, v] = polygon[(i + 1) % polygon.length];
    area += x * v - u * y;
    round += Math.hypot(u - x, v - y);
  }
  // As wide as an oblong of its area and outline would be.
  return { area: Math.abs(area) / 2, width: round > 0 ? Math.abs(area) / round : 0 };
}

/** Whether a face is drawn: of the storeys up to `cut`, a ceiling or a roof only with the roof on, and doors as they stand. */
const drawn = (owner, { cut, roof, doors }) => owner.storey <= cut && (!owner.ceiling || roof) && (!owner.state || owner.state === doors);

/** Every way of showing a scene that shows other faces: each storey cut open and the whole with its roof, its doors shut and open. */
function views(owners) {
  const storeys = [...new Set(owners.map((owner) => owner.storey))].sort((a, b) => a - b);
  const doors = owners.some((owner) => owner.state) ? ["shut", "open"] : ["shut"];
  const top = storeys.at(-1) ?? 0;
  return doors.flatMap((state) => [{ cut: top, roof: true, doors: state }, ...storeys.map((cut) => ({ cut, roof: false, doors: state }))]);
}

/**
 * For triangles that lie across `axis`: those close to one of them, `reach` or less off its plane and over it, each pair
 * once. They are kept by plane, `reach` thick, and along that in the order they begin.
 */
function planes(triangles, boxes, axis, reach) {
  const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
  const kept = new Map();
  const layer = (t) => Math.floor(boxes[t * 6 + axis] / reach);
  for (const t of triangles) {
    const key = layer(t);
    const found = kept.get(key);
    if (found) found.list.push(t);
    else kept.set(key, { list: [t], longest: 0 });
  }
  for (const plane of kept.values()) {
    plane.list.sort((p, q) => boxes[p * 6 + u] - boxes[q * 6 + u]);
    plane.low = Float64Array.from(plane.list, (t) => boxes[t * 6 + u]);
    for (const t of plane.list) plane.longest = Math.max(plane.longest, boxes[t * 6 + 3 + u] - boxes[t * 6 + u]);
  }
  return (t, found) => {
    const at = t * 6, key = layer(t);
    for (const near of [key - 1, key, key + 1]) {
      const plane = kept.get(near);
      if (!plane) continue;
      const { list, low, longest } = plane;
      let from = 0, to = low.length;
      while (from < to) {
        const half = (from + to) >> 1;
        if (low[half] < boxes[at + u] - longest) from = half + 1;
        else to = half;
      }
      for (let i = from; i < low.length && low[i] < boxes[at + 3 + u]; i += 1) {
        const o = list[i], b = o * 6;
        if (o <= t || boxes[b + 3 + u] <= boxes[at + u] || boxes[b + v] >= boxes[at + 3 + v] || boxes[b + 3 + v] <= boxes[at + v]) continue;
        found(o);
      }
    }
  };
}

/** Directions to look away from a face in, as (across, across, out). */
const LOOKS = [[0.03, 0.02, 1]];
for (const [tilt, count] of [[40, 6], [68, 6]]) {
  for (let i = 0; i < count; i += 1) {
    const turn = ((i + tilt / 100) * 360 * DEG) / count;
    LOOKS.push([Math.sin(tilt * DEG) * Math.cos(turn), Math.sin(tilt * DEG) * Math.sin(turn), Math.cos(tilt * DEG)]);
  }
}

/**
 * The pairs of faces that flicker: each `{ a, b, gap, area, width, at, normal, view }` for two owners, with the area over which
 * they lie `within` mm of one another in plain sight (`indoors`, where they are not seen from out of doors), the smallest
 * gap, and a place to look at, mm. Less than `area` mm², a patch of 16 mm square, or a strip less than `width` mm wide, about
 * a pixel from 3 m off, does not count.
 */
export function flicker(faces, { within = OUTDOORS, indoors = Math.min(within, INDOORS), area: least = 250, width: narrow = 3, room = 40, ignore = () => false } = {}) {
  const { points, owners } = faces;
  const count = owners.length;
  if (count === 0) return [];
  const tree = new Tree(points);
  const normals = new Float64Array(count * 3);
  for (let t = 0; t < count; t += 1) {
    const p = t * 9;
    const ux = points[p + 3] - points[p], uy = points[p + 4] - points[p + 1], uz = points[p + 5] - points[p + 2];
    const vx = points[p + 6] - points[p], vy = points[p + 7] - points[p + 1], vz = points[p + 8] - points[p + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const length = Math.hypot(x, y, z);
    normals.set([x / length, y / length, z / length], t * 3);
  }
  const flat = Math.cos(1 * DEG);
  const pairs = new Map();
  // Those that face along an axis, each way on its own, and the rest: most pairs of neighbours face different ways.
  const square = Math.cos(0.01 * DEG);
  const ways = Array.from({ length: 7 }, () => []);
  const wayOf = new Uint8Array(count);
  for (let t = 0; t < count; t += 1) {
    let way = 6;
    for (let k = 0; k < 3; k += 1) if (Math.abs(normals[t * 3 + k]) > square) way = 2 * k + (normals[t * 3 + k] > 0 ? 1 : 0);
    wayOf[t] = way;
    if (!owners[t].offset) ways[way].push(t);
  }
  // Those that face along an axis are gone through a plane at a time.
  const slant = tree.of(Uint32Array.from(ways[6]));
  const nearly = tree.of(Uint32Array.from(ways[6].filter((t) => Math.max(...[0, 1, 2].map((k) => Math.abs(normals[t * 3 + k]))) > flat - 1e-4)));
  const level = ways.slice(0, 6).map((triangles, way) => planes(triangles, tree.boxes, way >> 1, within));
  for (let t = 0; t < count; t += 1) {
    const a = owners[t];
    if (a.offset) continue;
    const n = [normals[t * 3], normals[t * 3 + 1], normals[t * 3 + 2]];
    let axes;
    const meet = (o) => {
      const b = owners[o];
      if (b === a || b.paint === a.paint || b.offset || (a.clear && b.clear)) return;
      if (a.state && b.state && a.state !== b.state) return;
      const along = n[0] * normals[o * 3] + n[1] * normals[o * 3 + 1] + n[2] * normals[o * 3 + 2];
      if (along < flat) return;
      if (ignore(a, b)) return;
      if (!axes) {
        // Two directions in the plane of the face.
        const [x, y, z] = n;
        const u = Math.abs(z) > 0.9 ? [1, 0, 0] : [0, 0, 1];
        const e = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
        const l = Math.hypot(...e);
        const e1 = e.map((k) => k / l);
        axes = [e1, [y * e1[2] - z * e1[1], z * e1[0] - x * e1[2], x * e1[1] - y * e1[0]]];
      }
      const origin = t * 9;
      const flatten = (triangle) => [0, 3, 6].map((k) => {
        const d = [0, 1, 2].map((i) => points[triangle * 9 + k + i] - points[origin + i]);
        return [axes[0], axes[1], n].map((axis) => axis[0] * d[0] + axis[1] * d[1] + axis[2] * d[2]);
      });
      const edges = flatten(t);
      let common = flatten(o);
      for (let i = 0; i < 3 && common.length; i += 1) {
        const [x, y] = edges[i], [u, v] = edges[(i + 1) % 3];
        common = clip(common, ([p, q]) => (u - x) * (q - y) - (v - y) * (p - x));
      }
      common = clip(common, (p) => within - p[2]);
      common = clip(common, (p) => within + p[2]);
      if (common.length < 3) return;
      const { area, width } = measure(common);
      if (area < 1 || width < 0.2) return;
      let key = pairs.get(a);
      if (!key) pairs.set(a, (key = new Map()));
      let pair = key.get(b);
      if (!pair) key.set(b, (pair = { a, b, pieces: [] }));
      const place = ([p, q, r]) => [0, 1, 2].map((i) => points[origin + i] + axes[0][i] * p + axes[1][i] * q + n[i] * Math.max(0, r));
      pair.pieces.push({ area, width, n, axes, gap: Math.min(...common.map((p) => Math.abs(p[2]))), corners: common.map(place) });
    };
    if (wayOf[t] === 6) slant.near(t, within, t, meet);
    else {
      level[wayOf[t]](t, meet);
      nearly.near(t, within, -1, meet);
    }
  }

  const all = views(owners);
  // The bodies whose faces close them up: their faces, each as long as it is large, add up to nothing.
  const sums = new Map();
  for (let t = 0; t < count; t += 1) {
    const p = t * 9;
    const u = [0, 1, 2].map((i) => points[p + 3 + i] - points[p + i]), v = [0, 1, 2].map((i) => points[p + 6 + i] - points[p + i]);
    const size = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const { body } = owners[t];
    let sum = sums.get(body);
    if (!sum) sums.set(body, (sum = [0, 0, 0, 0]));
    for (let i = 0; i < 3; i += 1) sum[i] += normals[t * 3 + i] * size;
    sum[3] += size;
  }
  const closed = new Set([...sums].filter(([, [x, y, z, size]]) => Math.hypot(x, y, z) < size * 1e-3).map(([body]) => body));
  /** One face of each solid a place is inside of. */
  const around = (x, y, z, d) => {
    const bodies = new Map();
    tree.ray(x, y, z, ...d, (t, _, leaving) => {
      const owner = owners[t];
      if (!closed.has(owner.body) || owner.clear) return;
      const met = bodies.get(owner.body) ?? bodies.set(owner.body, { owner, n: 0 }).get(owner.body);
      met.n += leaving ? 1 : -1;
    });
    return [...bodies.values()].filter(({ n }) => n > 0).map(({ owner }) => owner);
  };
  /**
   * What a ray away from a face meets first of a view: how far off, and whether that is the back of something, which hides
   * the face from an eye beyond it.
   */
  const look = (x, y, z, d, view, glazed = false) => {
    let first = Infinity, hidden = false;
    tree.ray(x, y, z, ...d, (t, distance, leaving) => {
      const owner = owners[t];
      if ((owner.clear && !glazed) || !drawn(owner, view)) return;
      if (distance < first - 1e-6 || (leaving && distance < first + 1e-6)) [first, hidden] = [distance, leaving];
      return first + 1e-3;
    });
    return { first, open: !hidden };
  };
  /** Whether somebody's eyes can be on the way: they are never less than `EYES` above what is under them. */
  const eyes = (x, y, z, d, reach, view) => [0.3, 0.6, 0.95].some((t) => {
    const way = Math.min(reach, 9000) * t;
    return look(x + d[0] * way, y + d[1] * way, z + d[2] * way, [1e-4, 1e-4, -1], view).first > EYES;
  });
  /** The first view in which a face is seen at a place. */
  const seen = (place, n, axes, choice) => {
    const [x, y, z] = place.map((c, i) => c + n[i] * 0.5);
    const ways = LOOKS.map(([p, q, r]) => [0, 1, 2].map((i) => axes[0][i] * p + axes[1][i] * q + n[i] * r));
    const solids = around(x, y, z, ways[0]);
    return choice.find((view) => !solids.some((owner) => drawn(owner, view)) && ways.some((d) => {
      const { first, open } = look(x, y, z, d, view);
      return open && first > room && (n[2] > -0.3 || eyes(x, y, z, d, first, view));
    }));
  };
  /** Whether a place is out in the open while the house has its roof on: it is then seen from much farther away. */
  const outside = (place, n, axes, view) => {
    const [x, y, z] = place.map((c, i) => c + n[i] * 0.5);
    return view.roof && LOOKS.some(([p, q, r]) => {
      const d = [0, 1, 2].map((i) => axes[0][i] * p + axes[1][i] * q + n[i] * r);
      return d[2] > -0.05 && look(x, y, z, d, view, true).first === Infinity;
    });
  };
  const found = [];
  for (const [a, others] of pairs) {
    for (const [b, { pieces }] of others) {
      if (pieces.reduce((sum, piece) => sum + piece.area, 0) < least || !pieces.some((piece) => piece.width >= narrow)) continue;
      const choice = all.filter((v) => drawn(a, v) && drawn(b, v));
      pieces.sort((p, q) => q.area - p.area);
      let area = 0, width = 0, gap = Infinity, at, shown, normal;
      for (const piece of pieces.slice(0, 40)) {
        const { corners, n, axes } = piece;
        const middle = [0, 1, 2].map((i) => corners.reduce((sum, c) => sum + c[i], 0) / corners.length);
        const places = [middle, ...corners.map((c) => c.map((x, i) => x + (middle[i] - x) * 0.15))];
        let hits = 0;
        for (const place of places) {
          const view = seen(place, n, axes, choice);
          // Level faces are far off only along the ground, where a line of sight crosses the gap at a slant.
          if (!view || (piece.gap > indoors && (Math.abs(n[2]) > 0.9 || !outside(place, n, axes, view)))) continue;
          hits += 1;
          if (!at || piece.gap < gap - 1e-3) [at, shown, normal] = [place, view, n];
        }
        if (!hits) continue;
        area += (piece.area * hits) / places.length;
        width = Math.max(width, piece.width);
        gap = Math.min(gap, piece.gap);
      }
      if (area >= least && width >= Math.max(narrow, from(gap) * PIXEL * SHOWS)) found.push({ a, b, gap, area, width, at, normal, view: shown });
    }
  }
  return found.sort((p, q) => q.area - p.area);
}

/** A finding in words. */
export function describe({ a, b, gap, area, width, at, normal, view }) {
  const name = (owner) => `${owner.id}${owner.part === undefined ? "" : ` part ${owner.part}`} (${owner.look})`;
  const mm = (values) => values.map((v) => Math.round(v)).join(", ");
  return `${name(a)} and ${name(b)}: ${gap.toFixed(2)} mm apart over ${(area / 100).toFixed(0)} cm², ${width.toFixed(0)} mm wide, at ${mm(at)} facing ${normal.map((v) => v.toFixed(1)).join(", ")}${view.roof ? "" : `, storey ${view.cut} cut open`}${a.state || b.state ? `, doors ${view.doors}` : ""}`;
}
