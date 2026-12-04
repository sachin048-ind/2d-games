// pathfinding.js — shortest paths (Dijkstra) and the optimal delivery route.
//
// The optimal route ("Par") is the cheapest way to:
//   start -> Post Office, then a series of trips Office -> doors -> Office,
//   each trip carrying at most `capacity` letters, until all are delivered.
// It uses exactly the same step costs as the player (mud = 2), so the
// player can match Par but never beat it.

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
 * @param map        TileMap
 * @param start      {x,y} player spawn
 * @param office     {x,y} Post Office doorstep
 * @param doors      [{x,y}] doorstep per letter (duplicates allowed)
 * @param capacity   max letters per trip
 * @returns {cost, trips, path, reachable}
 */
export function computeOptimalRoute(map, start, office, doors, capacity) {
  const points = [office, ...doors];
  const fields = points.map((p) => dijkstra(map, p.x, p.y));
  const d = (i, j) => fields[i].dist[map.index(points[j].x, points[j].y)];
  const startField = dijkstra(map, start.x, start.y);
  const startCost = startField.dist[map.index(office.x, office.y)];

  const n = doors.length;
  const full = (1 << n) - 1;

  // Cheapest closed tour Office -> letters in mask -> Office, per subset.
  const tripCost = new Array(full + 1).fill(Infinity);
  const tripSeq = new Array(full + 1).fill(null);
  for (let m = 1; m <= full; m++) {
    const members = bitsOf(m);
    if (members.length > capacity) continue;
    for (const perm of permutations(members)) {
      let c = 0, at = 0;
      for (const L of perm) { c += d(at, L + 1); at = L + 1; }
      c += d(at, 0);
      if (c < tripCost[m]) { tripCost[m] = c; tripSeq[m] = perm; }
    }
  }

  // Partition DP: best[mask] = cheapest set of trips delivering exactly mask.
  const best = new Array(full + 1).fill(Infinity);
  const choice = new Array(full + 1).fill(0);
  best[0] = 0;
  for (let m = 1; m <= full; m++) {
    const low = m & -m; // every trip set must contain the lowest letter once
    for (let s = m; s; s = (s - 1) & m) {
      if (!(s & low) || tripCost[s] === Infinity) continue;
      const c = best[m ^ s] + tripCost[s];
      if (c < best[m]) { best[m] = c; choice[m] = s; }
    }
  }

  const cost = startCost + best[full];
  if (!Number.isFinite(cost)) return { cost: Infinity, trips: [], path: [], reachable: false };

  const trips = [];
  for (let m = full; m; m ^= choice[m]) trips.push(tripSeq[choice[m]]);

  // Expand into a tile path for the results-screen overlay.
  const path = tracePath(map, startField, office.x, office.y);
  const append = (seg) => path.push(...seg.slice(1));
  for (const trip of trips) {
    let at = 0;
    for (const L of trip) {
      append(tracePath(map, fields[at], points[L + 1].x, points[L + 1].y));
      at = L + 1;
    }
    append(tracePath(map, fields[at], office.x, office.y));
  }
  return { cost, trips, path, reachable: true };
}
