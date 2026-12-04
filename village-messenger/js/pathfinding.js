// pathfinding.js — grid shortest paths, the distance table and route solvers.
//
// Step costs match the player exactly: entering a tile costs map.stepCost()
// (1, or 2 for mud). Because every step costs at least 1, the Manhattan
// distance never overestimates, so it is an admissible A* heuristic.
//
//   shortestPath(start, goal, map)   A* → array of tiles (start..goal), [] if unreachable
//   distance(start, goal, map)       A* → step cost, Infinity if unreachable
//   DistanceTable                    built once per level: Dijkstra from the
//                                    Post Office door and every house door
//   bestRouteLength(start, targets, table)
//                                    brute-force best visiting order (≤ 4 targets, ≤ 24 orders)
//   computeOptimalRoute(...)         "Par": exact multi-trip solver (satchel capacity),
//                                    built on the same distance table
//
// Tiles are { x, y } (x = col, y = row).

import { DIRS } from './config.js';

/** Minimal binary min-heap keyed by number. */
class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(key, value) {
    const a = this.items;
    a.push({ key, value });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].key <= a[i].key) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].key < a[m].key) m = l;
        if (r < a.length && a[r].key < a[m].key) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const NEIGHBOURS = Object.values(DIRS);

/** Single-source shortest paths over walkable tiles. */
export function dijkstra(map, sx, sy) {
  const n = map.cols * map.rows;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new MinHeap();
  const s = map.index(sx, sy);
  dist[s] = 0;
  heap.push(0, s);
  while (heap.size) {
    const { key: d, value: u } = heap.pop();
    if (d > dist[u]) continue;
    const ux = u % map.cols, uy = (u / map.cols) | 0;
    for (const { dx, dy } of NEIGHBOURS) {
      const nx = ux + dx, ny = uy + dy;
      if (!map.isWalkable(nx, ny)) continue;
      const v = map.index(nx, ny);
      const nd = d + map.stepCost(nx, ny);
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        heap.push(nd, v);
      }
    }
  }
  return { dist, prev };
}

/** Tile list from the field's source to (tx, ty), inclusive. */
export function tracePath(map, field, tx, ty) {
  const out = [];
  let i = map.index(tx, ty);
  if (field.dist[i] === Infinity) return out;
  while (i !== -1) {
    out.push({ x: i % map.cols, y: (i / map.cols) | 0 });
    i = field.prev[i];
  }
  return out.reverse();
}

const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** A* search; returns { path, cost }. */
function aStar(start, goal, map) {
  const n = map.cols * map.rows;
  const g = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const s = map.index(start.x, start.y), t = map.index(goal.x, goal.y);
  if (!map.isWalkable(goal.x, goal.y)) return { path: [], cost: Infinity };

  const heap = new MinHeap();
  g[s] = 0;
  heap.push(manhattan(start, goal), s);
  while (heap.size) {
    const { value: u } = heap.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    if (u === t) break;
    const ux = u % map.cols, uy = (u / map.cols) | 0;
    for (const { dx, dy } of NEIGHBOURS) {
      const nx = ux + dx, ny = uy + dy;
      if (!map.isWalkable(nx, ny)) continue;
      const v = map.index(nx, ny);
      const ng = g[u] + map.stepCost(nx, ny);
      if (ng < g[v]) {
        g[v] = ng;
        prev[v] = u;
        heap.push(ng + Math.abs(nx - goal.x) + Math.abs(ny - goal.y), v);
      }
    }
  }
  if (g[t] === Infinity) return { path: [], cost: Infinity };
  const path = [];
  for (let i = t; i !== -1; i = prev[i]) path.push({ x: i % map.cols, y: (i / map.cols) | 0 });
  return { path: path.reverse(), cost: g[t] };
}

/** Shortest tile path from start to goal (inclusive), or [] if unreachable. */
export function shortestPath(start, goal, map) { return aStar(start, goal, map).path; }

/** Step cost of the shortest path from start to goal (Infinity if unreachable). */
export function distance(start, goal, map) { return aStar(start, goal, map).cost; }

const keyOf = (p) => `${p.x},${p.y}`;
const EXTRA_FIELD_CACHE = 4; // on-demand fields kept for non-door starts (e.g. the player)

/**
 * All-pairs distances between the level's important points: the Post Office
 * door and every house door. One Dijkstra run per point at level load; any
 * distance/path FROM one of these points is then a table lookup.
 */
export class DistanceTable {
  constructor(map) {
    this.map = map;
    this.points = [map.office.door, ...map.houses.map((h) => h.door)];
    this.fields = new Map(this.points.map((p) => [keyOf(p), dijkstra(map, p.x, p.y)]));
    this.extra = new Map();
    // matrix[i][j] = steps from points[i] to points[j]
    this.matrix = this.points.map((a) => this.points.map((b) => this.dist(a, b)));
  }

  /** Dijkstra field from p: precomputed for doors, cached on demand otherwise. */
  field(p) {
    const k = keyOf(p);
    const known = this.fields.get(k) ?? this.extra.get(k);
    if (known) return known;
    const f = dijkstra(this.map, p.x, p.y);
    this.extra.set(k, f);
    if (this.extra.size > EXTRA_FIELD_CACHE) this.extra.delete(this.extra.keys().next().value);
    return f;
  }

  dist(a, b) { return this.field(a).dist[this.map.index(b.x, b.y)]; }
  path(a, b) { return tracePath(this.map, this.field(a), b.x, b.y); }

  /** Concatenated tile path start -> stops[0] -> stops[1] -> ... */
  pathThrough(start, stops) {
    const out = [start];
    let at = start;
    for (const stop of stops) { out.push(...this.path(at, stop).slice(1)); at = stop; }
    return out;
  }
}

export const MAX_BRUTE_TARGETS = 4; // 4! = 24 orders

/**
 * Best order to visit every target from start. Brute force over all
 * permutations using the distance table.
 * @param options.end  optional {x,y} to finish at after the last target
 *                     (e.g. back at the Post Office); open route by default
 * @returns { length, order } — order is the targets array reordered
 */
export function bestRouteLength(start, targets, table, { end = null } = {}) {
  if (targets.length > MAX_BRUTE_TARGETS) {
    throw new RangeError(`bestRouteLength: at most ${MAX_BRUTE_TARGETS} targets (got ${targets.length})`);
  }
  let best = { length: Infinity, order: [] };
  for (const order of permutations(targets)) {
    let length = 0, at = start;
    for (const t of order) { length += table.dist(at, t); at = t; }
    if (end) length += table.dist(at, end);
    if (length < best.length) best = { length, order };
  }
  return best;
}

function* permutations(arr) {
  if (arr.length <= 1) { yield arr.slice(); return; }
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) yield [arr[i], ...p];
  }
}

function bitsOf(mask) {
  const out = [];
  for (let i = 0; mask; i++, mask >>= 1) if (mask & 1) out.push(i);
  return out;
}

/**
 * "Par": the cheapest way to deliver every letter, given the satchel size.
 * Exact: tries every way to split letters into trips (≤ capacity each) and
 * every order within a trip, using the distance table for all lookups.
 *
 * @param table      DistanceTable for the level
 * @param start      {x,y} player spawn
 * @param doors      [{x,y}] doorstep per letter (duplicates allowed)
 * @param capacity   max letters per trip
 * @param options.returnToOffice  false (default): the level ends on the last
 *                   delivery, so the final trip does not walk back
 * @param options.firstTrip  letter indices that must form the first trip
 * @param options.secondTripSize  if set, the next trip carries exactly this many letters
 * @returns {cost, trips, path, reachable}  trips are in walking order
 */
export function computeOptimalRoute(table, start, doors, capacity, { returnToOffice = false, firstTrip = [], secondTripSize = 0 } = {}) {
  const { map } = table;
  const office = map.office.door;
  const points = [office, ...doors];
  const d = (i, j) => table.dist(points[i], points[j]);
  const startCost = table.dist(start, office);

  const n = doors.length;
  const full = (1 << n) - 1;

  // Per subset of letters (at most `capacity`), the cheapest visiting order:
  //   closed[m] — Office -> letters -> back to Office (an intermediate trip)
  //   open[m]   — Office -> letters, ending at the last door (the final trip)
  const closed = new Array(full + 1).fill(Infinity), closedSeq = new Array(full + 1).fill(null);
  const open = new Array(full + 1).fill(Infinity), openSeq = new Array(full + 1).fill(null);
  for (let m = 1; m <= full; m++) {
    const members = bitsOf(m);
    if (members.length > capacity) continue;
    for (const perm of permutations(members)) {
      let c = 0, at = 0;
      for (const L of perm) { c += d(at, L + 1); at = L + 1; }
      if (c < open[m]) { open[m] = c; openSeq[m] = perm; }
      c += d(at, 0);
      if (c < closed[m]) { closed[m] = c; closedSeq[m] = perm; }
    }
  }

  // Partition DP over closed trips: best[mask] = cheapest round trips delivering mask.
  const best = new Array(full + 1).fill(Infinity);
  const choice = new Array(full + 1).fill(0);
  best[0] = 0;
  for (let m = 1; m <= full; m++) {
    const low = m & -m; // every trip set must contain the lowest letter once
    for (let s = m; s; s = (s - 1) & m) {
      if (!(s & low) || closed[s] === Infinity) continue;
      const c = best[m ^ s] + closed[s];
      if (c < best[m]) { best[m] = c; choice[m] = s; }
    }
  }

  // Pick the final trip: open (ends at a door) unless we must return.
  // Cheapest way to finish `mask` from the office: round trips, then a final
  // open trip (or all round trips when we must return). Returns { total, last }.
  const finish = (mask) => {
    if (!mask) return { total: 0, last: 0 };
    if (returnToOffice) return { total: best[mask], last: 0 };
    let total = Infinity, last = 0;
    for (let s = mask; s; s = (s - 1) & mask) {
      const c = best[mask ^ s] + open[s];
      if (c < total) { total = c; last = s; }
    }
    return { total, last };
  };
  const popcount = (m) => bitsOf(m).length;

  // Optional fixed leading trips (Level 1 tutorial): first the given letters,
  // then a trip of exactly `secondTripSize` letters of the player's choice.
  const forced = firstTrip.reduce((m, i) => m | (1 << i), 0);
  const lead = [];                 // [{ mask, back }]
  let rest = full & ~forced;
  let leadCost = 0;
  if (forced) {
    const back = !!rest || returnToOffice;
    leadCost += back ? closed[forced] : open[forced];
    lead.push({ mask: forced, back });
  }
  let tail = finish(rest);
  if (secondTripSize && popcount(rest) >= secondTripSize) {
    let bestSecond = null;
    for (let s = rest; s; s = (s - 1) & rest) {
      if (popcount(s) !== secondTripSize) continue;
      const after = rest & ~s;
      const back = !!after || returnToOffice;
      const c = (back ? closed[s] : open[s]) + finish(after).total;
      if (!bestSecond || c < bestSecond.c) bestSecond = { c, s, back, after };
    }
    if (bestSecond) {
      leadCost += bestSecond.back ? closed[bestSecond.s] : open[bestSecond.s];
      lead.push({ mask: bestSecond.s, back: bestSecond.back });
      rest = bestSecond.after;
      tail = finish(rest);
    }
  }

  const cost = startCost + leadCost + tail.total;
  if (!Number.isFinite(cost)) return { cost: Infinity, trips: [], path: [], reachable: false };

  const trips = lead.map(({ mask, back }) => ({ seq: (back ? closedSeq : openSeq)[mask], back }));
  for (let m = rest ^ tail.last; m; m ^= choice[m]) trips.push({ seq: closedSeq[choice[m]], back: true });
  if (tail.last) trips.push({ seq: openSeq[tail.last], back: false });

  // Expand into a tile path for the results-screen overlay.
  let path = table.path(start, office);
  for (const { seq, back } of trips) {
    const stops = seq.map((L) => points[L + 1]);
    if (back) stops.push(office);
    path = path.concat(table.pathThrough(office, stops).slice(1));
  }
  return { cost, trips: trips.map((t) => t.seq), path, reachable: true };
}
