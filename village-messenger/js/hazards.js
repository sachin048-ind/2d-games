// hazards.js — everything in a level that can slow, block or hurt the player.
//
//   Hazard     base class: kind, damaging flag, AABB bounds, hits(player)
//   Dog        patrols waypoints; chases the player within 4 tiles (direct
//              pursuit with tile collision); walks back to its patrol route
//              (A*) when the player is out of range or was just hit
//   Cart       shuttles back and forth on a fixed road lane at high speed;
//              damages the player on contact
//   MudPatch   tile-based slow zone made of tile 9 (the slowdown itself is the
//              map's speed modifier; the patch tracks contact and draws bubbles)
//   RoadBlock  barricade on one tile that opens/closes on a timer, changing the
//              walkable grid; the game recomputes the live distance table
//
// Every hazard collides with the player as an axis-aligned box (AABB).
// Positions are in pixels (centre of the hazard).
//
// Game interface:
//   hazard.update(dt, env)   env = { player, map, onMapChanged() }
//   hazard.hits(player)      AABB overlap with the player's 20×20 hitbox
//   hazard.draw(ctx, time)   hazard.layer: 'ground' (under actors) | 'actor'
//   buildHazards(level, map) creates a level's hazards from level.hazards
//                            plus a MudPatch for every tile-9 area

import { TILE, TILE_TYPE, HAZARDS } from './config.js';
import { HITBOX as PLAYER_BOX } from './player.js';
import { shortestPath } from './pathfinding.js';
import { roundRect, circle } from './renderer.js';

// ---------------------------------------------------------------- helpers

const tileCenter = (t) => ({ x: t.x * TILE + TILE / 2, y: t.y * TILE + TILE / 2 });
const toTile = (px, py) => ({ x: Math.floor(px / TILE), y: Math.floor(py / TILE) });

/** AABB overlap test for { x, y, w, h } boxes (top-left + size). */
export const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The player's hitbox as an AABB. */
export const playerBox = (p) => ({ x: p.px - PLAYER_BOX / 2, y: p.py - PLAYER_BOX / 2, w: PLAYER_BOX, h: PLAYER_BOX });

const centeredBox = (cx, cy, w, h) => ({ x: cx - w / 2, y: cy - h / 2, w, h });

/** True if a box of size `size` centred at (cx, cy) overlaps a non-walkable tile. */
function boxBlocked(cx, cy, size, map) {
  const half = size / 2, e = 0.01;
  const c0 = Math.floor((cx - half) / TILE), c1 = Math.floor((cx + half - e) / TILE);
  const r0 = Math.floor((cy - half) / TILE), r1 = Math.floor((cy + half - e) / TILE);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!map.isWalkable(c, r)) return true;
  return false;
}

/**
 * Moves an entity (player or dog) whose box overlaps a blocked tile to the
 * nearest tile centre where its box fits. Breadth-first over walkable tiles,
 * so "nearest" means fewest tiles away, then shortest pixel distance.
 * Returns true if it moved.
 */
export function pushToNearestWalkable(ent, size, map, maxRadius = 6) {
  if (!boxBlocked(ent.px, ent.py, size, map)) return false;
  const start = toTile(ent.px, ent.py);
  const seen = new Set([`${start.x},${start.y}`]);
  let frontier = [start];
  for (let r = 0; r <= maxRadius && frontier.length; r++) {
    const fits = frontier
      .filter((t) => map.isWalkable(t.x, t.y))
      .map(tileCenter)
      .filter((c) => !boxBlocked(c.x, c.y, size, map))
      .sort((a, b) => Math.hypot(a.x - ent.px, a.y - ent.py) - Math.hypot(b.x - ent.px, b.y - ent.py));
    if (fits.length) {
      if (ent.placeAt) ent.placeAt(fits[0].x, fits[0].y); else { ent.px = fits[0].x; ent.py = fits[0].y; }
      return true;
    }
    const next = [];
    for (const t of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = { x: t.x + dx, y: t.y + dy }, k = `${n.x},${n.y}`;
        if (!seen.has(k) && map.inBounds(n.x, n.y)) { seen.add(k); next.push(n); }
      }
    }
    frontier = next;
  }
  return false;
}

/** Axis-separated move with tile collision (slides along walls). */
function moveWithCollision(ent, dx, dy, size, map) {
  if (dx && !boxBlocked(ent.px + dx, ent.py, size, map)) ent.px += dx;
  if (dy && !boxBlocked(ent.px, ent.py + dy, size, map)) ent.py += dy;
}

/** Position along a ping-pong polyline: s in [0, 2·length). Returns { x, y, dx, dy }. */
function pingPong(points, segLengths, length, s) {
  const forward = s < length;
  let d = forward ? s : 2 * length - s;
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (d <= len || i === segLengths.length - 1) {
      const a = points[i], b = points[i + 1];
      const t = len ? Math.min(1, d / len) : 0;
      const sign = forward ? 1 : -1;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        dx: Math.sign(b.x - a.x) * sign,
        dy: Math.sign(b.y - a.y) * sign,
      };
    }
    d -= len;
  }
  return { ...points[0], dx: 1, dy: 0 };
}

/** Pixel waypoints + segment lengths for a tile-coordinate rail. */
function rail(tiles) {
  const points = tiles.map(tileCenter);
  const segLengths = [];
  for (let i = 1; i < points.length; i++) {
    segLengths.push(Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  return { points, segLengths, length: segLengths.reduce((a, b) => a + b, 0) };
}

// ================================================================== base

export class Hazard {
  constructor(kind, { damaging = false, layer = 'actor' } = {}) {
    this.kind = kind;
    this.damaging = damaging;   // contact costs a life / step penalty
    this.layer = layer;         // draw order: 'ground' below actors
  }

  /** AABB in pixels: { x, y, w, h }. Subclasses override. */
  get bounds() { return { x: 0, y: 0, w: 0, h: 0 }; }

  /** AABB collision with the player's hitbox. */
  hits(player) { return overlaps(this.bounds, playerBox(player)); }

  /** Direction to knock the player back: away from the hazard's centre. */
  knockbackDir(player) {
    const b = this.bounds;
    const dx = player.px - (b.x + b.w / 2), dy = player.py - (b.y + b.h / 2);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return { x: 0, y: 1 };
    // Snap to the dominant axis so the push is a clean one-tile shove.
    return Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  }

  update() {}
  draw() {}
}

// =================================================================== Dog


export class Dog extends Hazard {
  /**
   * @param path        patrol waypoints in tiles (walked back and forth)
   * @param speed       patrol speed, tiles/s
   * @param chaseSpeed  pursuit speed, tiles/s (default 1.35 × patrol)
   * @param offset      starting distance along the patrol loop, tiles
   */
  constructor({ path, speed = 3, chaseSpeed = null, offset = 0 }) {
    super('dog', { damaging: true });
    this.rail = rail(path);
    this.baseSpeed = speed;          // tiles/s; scaled live by HAZARDS.DOG_SPEED_SCALE
    this.baseChaseSpeed = chaseSpeed; // tiles/s or null = baseSpeed × HAZARDS.DOG_CHASE_FACTOR
    this.s = (offset * TILE) % (2 * this.rail.length || 1);
    this.mode = 'patrol';       // 'patrol' | 'chase' | 'return'
    this.alerted = false;       // one-frame event: just started chasing (game plays a bark)
    this.returnPath = [];       // tile centres back to the patrol route
    this.vx = 1; this.vy = 0;   // facing (for drawing)
    this.anim = 0;
    this.placeOnRail();
  }

  get bounds() { return centeredBox(this.px, this.py, HAZARDS.DOG_BOX, HAZARDS.DOG_BOX); }

  /** Pixels per second, read live from the tuning config. */
  get speed() { return this.baseSpeed * HAZARDS.DOG_SPEED_SCALE * TILE; }
  get chaseSpeed() {
    return (this.baseChaseSpeed ?? this.baseSpeed * HAZARDS.DOG_CHASE_FACTOR) * HAZARDS.DOG_SPEED_SCALE * TILE;
  }

  placeOnRail() {
    const p = pingPong(this.rail.points, this.rail.segLengths, this.rail.length, this.s);
    this.px = p.x; this.py = p.y;
    this.vx = p.dx; this.vy = p.dy;
  }

  distanceTo(player) { return Math.hypot(player.px - this.px, player.py - this.py) / TILE; }

  update(dt, { player, map }) {
    const dist = this.distanceTo(player);
    const playerSafe = player.invuln > 0;  // just hit: leave them alone

    if (this.mode === 'patrol' && dist < HAZARDS.DOG_CHASE_RADIUS && !playerSafe) {
      this.mode = 'chase';
      this.alerted = true;
    }
    if (this.mode === 'chase' && (dist > HAZARDS.DOG_GIVE_UP_RADIUS || playerSafe)) this.startReturn(map);
    if (this.mode === 'return' && dist < HAZARDS.DOG_CHASE_RADIUS && !playerSafe) this.mode = 'chase';

    if (this.mode === 'patrol') this.patrol(dt);
    else if (this.mode === 'chase') this.chase(dt, player, map);
    else this.walkBack(dt, map);

    this.anim += dt * (this.mode === 'chase' ? 16 : 10);
  }

  patrol(dt) {
    if (this.rail.length > 0) this.s = (this.s + this.speed * dt) % (2 * this.rail.length);
    this.placeOnRail();
  }

  /** Simple direct pursuit, colliding with walls (it can get stuck behind trees). */
  chase(dt, player, map) {
    const dx = player.px - this.px, dy = player.py - this.py;
    const len = Math.hypot(dx, dy) || 1;
    const here = toTile(this.px, this.py);
    const step = this.chaseSpeed * map.getSpeedModifier(here.x, here.y) * dt;
    this.vx = dx / len; this.vy = dy / len;
    moveWithCollision(this, this.vx * step, this.vy * step, HAZARDS.DOG_BOX, map);
  }

  /** Plans an A* path back to the point on the rail where the chase began. */
  startReturn(map) {
    this.mode = 'return';
    const home = this.rail.points.length ? pingPong(this.rail.points, this.rail.segLengths, this.rail.length, this.s) : this;
    const path = shortestPath(toTile(this.px, this.py), toTile(home.x, home.y), map);
    this.returnPath = [...path.slice(1).map(tileCenter), { x: home.x, y: home.y }];
  }

  walkBack(dt, map) {
    const target = this.returnPath[0];
    if (!target) { this.mode = 'patrol'; return; }
    const dx = target.x - this.px, dy = target.y - this.py;
    const len = Math.hypot(dx, dy);
    const here = toTile(this.px, this.py);
    const step = this.speed * map.getSpeedModifier(here.x, here.y) * dt;
    if (len <= step) {
      this.px = target.x; this.py = target.y;
      this.returnPath.shift();
      if (!this.returnPath.length) this.mode = 'patrol';
      return;
    }
    this.vx = dx / len; this.vy = dy / len;
    this.px += this.vx * step;
    this.py += this.vy * step;
  }

  draw(ctx) {
    const cx = this.px, cy = this.py;
    const angle = Math.atan2(this.vy, this.vx);
    const leg = Math.sin(this.anim) * 3;

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 9, 12, 5, 0, 0, Math.PI * 2); ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = '#5c3a1f';                                       // legs
    ctx.fillRect(4 + leg, -9, 4, 4); ctx.fillRect(4 - leg, 5, 4, 4);
    ctx.fillRect(-8 - leg, -9, 4, 4); ctx.fillRect(-8 + leg, 5, 4, 4);
    ctx.strokeStyle = '#7a4c28'; ctx.lineWidth = 3; ctx.lineCap = 'round';   // wagging tail
    ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, Math.sin(this.anim * 2) * 5); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#8a5a33';                                       // body
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4224';
    ctx.beginPath(); ctx.ellipse(-2, 0, 5, 4, 0, 0, Math.PI * 2); ctx.fill();
    circle(ctx, 11, 0, 6.5, '#9a6a40');                              // head, ears, nose
    ctx.fillStyle = '#4a2d16';
    ctx.beginPath(); ctx.ellipse(9, -6, 3, 2, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, 6, 3, 2, -0.5, 0, Math.PI * 2); ctx.fill();
    circle(ctx, 17, 0, 2.2, '#222');
    ctx.restore();

    // "!" while chasing, "?" while walking back
    if (this.mode !== 'patrol') {
      const chasing = this.mode === 'chase';
      ctx.fillStyle = '#fff';
      roundRect(ctx, cx - 6, cy - 32, 12, 15, 4);
      ctx.fill();
      ctx.fillStyle = chasing ? '#d62d20' : '#5a6b7a';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(chasing ? '!' : '?', cx, cy - 24);
    }
  }
}

// ================================================================== Cart

export class Cart extends Hazard {
  /**
   * @param lane   [{x,y}, {x,y}] tile endpoints of a straight road lane
   * @param speed  tiles/s (fast)
   * @param offset starting distance along the lane loop, tiles
   */
  constructor({ lane, speed = 6, offset = 0 }) {
    super('cart', { damaging: true });
    this.rail = rail(lane);
    this.baseSpeed = speed;          // tiles/s; scaled live by HAZARDS.CART_SPEED_SCALE
    this.s = (offset * TILE) % (2 * this.rail.length || 1);
    this.horizontal = lane[0].y === lane[1].y;
    this.travelled = 0;          // drives wheel rotation
    this.place();
  }

  get bounds() {
    const { CART_LENGTH: l, CART_WIDTH: w } = HAZARDS;
    return this.horizontal ? centeredBox(this.px, this.py, l, w) : centeredBox(this.px, this.py, w, l);
  }

  get speed() { return this.baseSpeed * HAZARDS.CART_SPEED_SCALE * TILE; }

  place() {
    const p = pingPong(this.rail.points, this.rail.segLengths, this.rail.length, this.s);
    this.px = p.x; this.py = p.y;
    this.dir = this.horizontal ? p.dx : p.dy;  // +1 / -1 along the lane
  }

  /** A cart shoves the player sideways, off its lane (not along it). */
  knockbackDir(player) {
    if (this.horizontal) return { x: 0, y: player.py < this.py ? -1 : 1 };
    return { x: player.px < this.px ? -1 : 1, y: 0 };
  }

  update(dt) {
    const d = this.speed * dt;
    this.s = (this.s + d) % (2 * this.rail.length || 1);
    this.travelled += d;
    this.place();
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.px, this.py);
    if (!this.horizontal) ctx.rotate(Math.PI / 2);
    if (this.dir < 0) ctx.scale(-1, 1);              // face the way it moves

    ctx.fillStyle = 'rgba(0,0,0,0.3)';              // shadow
    ctx.beginPath(); ctx.ellipse(1, 11, 16, 4, 0, 0, Math.PI * 2); ctx.fill();

    const spin = this.travelled / 6;                // wheels (radius ~6px)
    for (const wx of [-8, 8]) {
      for (const wy of [-11, 11]) {
        circle(ctx, wx, wy, 5, '#3b2a1a');
        ctx.strokeStyle = '#c9a46a'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(wx + Math.cos(spin) * 4, wy + Math.sin(spin) * 4);
        ctx.lineTo(wx - Math.cos(spin) * 4, wy - Math.sin(spin) * 4);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#9c6b3c';                      // bed with planks
    roundRect(ctx, -14, -9, 26, 18, 3);
    ctx.fill();
    ctx.strokeStyle = '#6e4724'; ctx.lineWidth = 1;
    for (let x = -9; x < 12; x += 5) { ctx.beginPath(); ctx.moveTo(x, -9); ctx.lineTo(x, 9); ctx.stroke(); }
    ctx.fillStyle = '#e3c26a';                      // hay load
    roundRect(ctx, -11, -6, 16, 12, 4);
    ctx.fill();
    ctx.fillStyle = '#5a391c';                      // shafts at the front
    ctx.fillRect(12, -6, 8, 2); ctx.fillRect(12, 4, 8, 2);
    ctx.restore();
  }
}

// ============================================================== MudPatch

export class MudPatch extends Hazard {
  /** @param tiles  [{x,y}] tiles of one connected tile-9 area */
  constructor(tiles) {
    super('mud', { damaging: false, layer: 'ground' });
    this.tiles = tiles;
    const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    this.box = { x: minX * TILE, y: minY * TILE, w: (Math.max(...xs) - minX + 1) * TILE, h: (Math.max(...ys) - minY + 1) * TILE };
    this.playerInside = false;
    this.feet = null;
  }

  get bounds() { return this.box; }

  /** Tile-accurate AABB test: the player's box against each mud tile. */
  hits(player) {
    const pb = playerBox(player);
    if (!overlaps(this.box, pb)) return false;
    return this.tiles.some((t) => overlaps({ x: t.x * TILE, y: t.y * TILE, w: TILE, h: TILE }, pb));
  }

  update(dt, { player }) {
    this.playerInside = this.hits(player);
    this.feet = this.playerInside ? { x: player.px, y: player.py + 12, moving: player.moving } : null;
  }

  draw(ctx, time) {
    // Bubbles rising and popping, staggered per tile.
    for (const t of this.tiles) {
      const phase = (time * 0.7 + ((t.x * 7 + t.y * 13) % 10) / 10) % 1;
      const r = 1 + phase * 3.5;
      ctx.strokeStyle = `rgba(150, 110, 60, ${0.7 * (1 - phase)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(t.x * TILE + 10 + ((t.x * 5) % 12), t.y * TILE + 12 + ((t.y * 3) % 10), r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Ripple around the player's feet while wading.
    if (this.feet) {
      const ripple = (time * 2) % 1;
      ctx.strokeStyle = `rgba(95, 65, 35, ${0.8 - ripple * 0.6})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(this.feet.x, this.feet.y, 9 + ripple * (this.feet.moving ? 8 : 4), 3.5 + ripple * 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** One MudPatch per connected area of tile 9 in the map. */
  static fromMap(map) {
    const seen = new Set();
    const patches = [];
    map.forEachTile((col, row, t) => {
      if (t !== TILE_TYPE.MUD || seen.has(map.index(col, row))) return;
      const tiles = [];
      const stack = [[col, row]];
      while (stack.length) {
        const [c, r] = stack.pop();
        const k = map.index(c, r);
        if (seen.has(k) || map.getTile(c, r) !== TILE_TYPE.MUD) continue;
        seen.add(k);
        tiles.push({ x: c, y: r });
        stack.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
      }
      patches.push(new MudPatch(tiles));
    });
    return patches;
  }
}

// ============================================================= RoadBlock

export class RoadBlock extends Hazard {
  /**
   * @param tile       {x,y} the barricaded tile
   * @param period     seconds between toggles (default HAZARDS.ROADBLOCK_PERIOD)
   * @param startOpen  initial state
   */
  constructor({ tile, period = HAZARDS.ROADBLOCK_PERIOD, startOpen = true }) {
    super('roadblock', { damaging: false, layer: 'ground' });
    this.tile = tile;
    this.period = period;
    this.startOpen = startOpen;
    this.time = 0;
    this.open = true;            // map starts open; the first update applies startOpen
    this.applied = false;
  }

  get bounds() { return { x: this.tile.x * TILE, y: this.tile.y * TILE, w: TILE, h: TILE }; }

  /** State the timer asks for right now. */
  get wantsOpen() {
    const phase = Math.floor(this.time / this.period) % 2;
    return (phase === 0) === this.startOpen;
  }

  /** Seconds until the next toggle (for the countdown ring). */
  get timeToToggle() { return this.period - (this.time % this.period); }

  update(dt, { player, map, hazards = [], onMapChanged }) {
    this.time += dt;
    const want = this.wantsOpen;
    if (this.applied && want === this.open) return;
    this.open = want;
    this.applied = true;
    map.setBlocked(this.tile.x, this.tile.y, !this.open);
    // Closing on top of someone: push them to the nearest walkable tile.
    let pushedPlayer = false;
    if (!this.open) {
      pushedPlayer = pushToNearestWalkable(player, PLAYER_BOX, map);
      for (const h of hazards) if (h.kind === 'dog') pushToNearestWalkable(h, HAZARDS.DOG_BOX, map);
    }
    onMapChanged?.(this, { pushedPlayer });
  }

  draw(ctx, time) {
    const x = this.tile.x * TILE, y = this.tile.y * TILE;
    const warn = this.timeToToggle < HAZARDS.ROADBLOCK_WARNING && Math.floor(time * 6) % 2 === 0;

    // Posts on both sides
    ctx.fillStyle = '#4a3020';
    ctx.fillRect(x + 1, y + 6, 4, 22);
    ctx.fillRect(x + TILE - 5, y + 6, 4, 22);

    if (this.open) {
      // Barrier swung up against the left post
      ctx.save();
      ctx.translate(x + 3, y + 14);
      ctx.rotate(-Math.PI / 2.4);
      stripes(ctx, 0, -3, TILE - 6, 6);
      ctx.restore();
    } else {
      stripes(ctx, x + 1, y + 11, TILE - 2, 7);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + 1, y + 18, TILE - 2, 2);
    }

    // Countdown ring: how long until it toggles (blinks just before).
    const frac = this.timeToToggle / this.period;
    ctx.strokeStyle = warn ? '#ffd54a' : this.open ? '#5fd17d' : '#ff5a4a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + TILE / 2, y - 6, 6, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  }
}

function stripes(ctx, x, y, w, h) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#d6332a';
  for (let i = 0; i < w; i += 8) ctx.fillRect(x + i, y, Math.min(4, w - i), h);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

// ============================================================== factory

const TYPES = { dog: Dog, cart: Cart, roadblock: RoadBlock };

/** A level's hazards: its `hazards` list plus one MudPatch per mud area. */
export function buildHazards(level, map) {
  const defined = (level.hazards ?? []).map((def) => {
    const Type = TYPES[def.type];
    if (!Type) throw new Error(`Unknown hazard type "${def.type}"`);
    return new Type(def);
  });
  return [...MudPatch.fromMap(map), ...defined];
}
