// player.js — the messenger (blue uniform, cap, leather satchel).
//
// Movement is smooth pixel movement:
//   - input is a direction vector (8 directions, normalised so diagonals
//     aren't faster); the sprite faces one of 4 directions
//   - speed = PLAYER.SPEED tiles/s × tile speed modifier (road 1.2, mud 0.5)
//   - a 20×20 AABB hitbox collides with non-walkable tiles, resolved one
//     axis at a time, so pushing into a wall at an angle slides along it
//   - "corner assist" nudges the player into 1-tile gaps when they are
//     slightly misaligned, so corridors and doorways don't snag
//
// Step counting: every time the player's centre enters a different tile,
// stepsTaken grows by that tile's step cost (1, or 2 for mud). A diagonal
// corner-crossing counts the tile it cut through too, so a route can never
// score fewer steps than the 4-directional Par computed by pathfinding.js.

import { TILE, PLAYER, HAZARDS } from './config.js';
import { roundRect, circle } from './renderer.js';

export const HITBOX = PLAYER.HITBOX;      // px, square, centred on the player (config)
const HALF = HITBOX / 2;
const EPS = 0.01;                         // keeps the box just off wall edges (geometry, not tuning)

const COLORS = {
  uniform: '#2e5aa8', trousers: '#1d2f55', cap: '#1f3c78', skin: '#f2c79b',
  satchel: '#8b5a2b', strap: '#6b4a22', letter: '#ffffff',
};

export class Player {
  /** Spawns at the centre of tile (col, row), normally the Post Office door. */
  constructor(col, row) {
    this.dir = 'down';
    this.stepsTaken = 0;
    this.teleport(col, row);
  }

  /** Moves instantly to a tile centre (spawn). Steps are kept. */
  teleport(col, row) {
    this.px = col * TILE + TILE / 2;      // centre, in pixels
    this.py = row * TILE + TILE / 2;
    this.tx = col;                        // tile containing the centre
    this.ty = row;
    this.moving = false;
    this.walkTime = 0;
    this.frame = 0;                       // walk-bob frame: 0 or 1
    this.invuln = 0;
    this.knock = null;                    // active knockback, see knockBack()
  }

  /**
   * Hit by a hazard: slide `HAZARDS.KNOCKBACK_TILES` tiles along (dirX, dirY)
   * over HAZARDS.KNOCKBACK_TIME seconds, stopping at walls. Input is ignored
   * meanwhile. Tiles entered still count as steps (the player really moved).
   */
  knockBack(dirX, dirY) {
    const len = Math.hypot(dirX, dirY) || 1;
    const distance = HAZARDS.KNOCKBACK_TILES * TILE;
    this.knock = { dx: dirX / len, dy: dirY / len, left: distance, speed: distance / HAZARDS.KNOCKBACK_TIME };
  }

  /**
   * Moves the player without counting steps (e.g. pushed off a barricade
   * that closed under them). Cancels any knockback in progress.
   */
  placeAt(px, py) {
    this.px = px;
    this.py = py;
    this.tx = Math.floor(px / TILE);
    this.ty = Math.floor(py / TILE);
    this.knock = null;
  }

  /** Position in tile units with tile centres at integers (used by dogs). */
  get x() { return this.px / TILE - 0.5; }
  get y() { return this.py / TILE - 0.5; }

  /**
   * @param dt     seconds
   * @param input  { x, y } each -1, 0 or 1
   * @param map    TileMap
   * @returns      tiles entered this frame: [{ x, y, cost }]
   */
  update(dt, input, map) {
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.knock) return this.updateKnockback(dt, map);

    let { x: ix, y: iy } = input;
    this.moving = ix !== 0 || iy !== 0;
    if (!this.moving) {
      this.walkTime = 0;
      this.frame = 0;
      return [];
    }

    this.face(ix, iy);
    if (ix && iy) { ix *= Math.SQRT1_2; iy *= Math.SQRT1_2; }

    const speed = PLAYER.SPEED * TILE * map.getSpeedModifier(this.tx, this.ty);
    const dist = speed * dt;

    // Axis-separated movement: X first, then Y. A blocked axis is clamped
    // to the wall while the other axis keeps moving (wall sliding).
    const blockedX = ix !== 0 && !this.moveAxis('x', ix * dist, map);
    const blockedY = iy !== 0 && !this.moveAxis('y', iy * dist, map);
    if (blockedX && iy === 0) this.cornerAssist('x', Math.sign(ix), dist, map);
    if (blockedY && ix === 0) this.cornerAssist('y', Math.sign(iy), dist, map);

    this.walkTime += dt;
    this.frame = Math.floor(this.walkTime / PLAYER.WALK_FRAME_TIME) % 2;

    return this.trackTile(map);
  }

  updateKnockback(dt, map) {
    const k = this.knock;
    const step = Math.min(k.left, k.speed * dt);
    const freeX = !k.dx || this.moveAxis('x', k.dx * step, map);
    const freeY = !k.dy || this.moveAxis('y', k.dy * step, map);
    k.left -= step;
    if (k.left <= 0 || (!freeX && !freeY)) this.knock = null; // done, or pinned to a wall
    this.moving = false;
    return this.trackTile(map);
  }

  face(ix, iy) {
    const horizontal = ix > 0 ? 'right' : 'left';
    const vertical = iy > 0 ? 'down' : 'up';
    if (ix && iy) {
      // Diagonal: keep the current facing if it is one of the two components.
      if (this.dir !== horizontal && this.dir !== vertical) this.dir = horizontal;
    } else {
      this.dir = ix ? horizontal : vertical;
    }
  }

  /** True if the hitbox centred at (cx, cy) overlaps any non-walkable tile. */
  collides(cx, cy, map) {
    const c0 = Math.floor((cx - HALF) / TILE), c1 = Math.floor((cx + HALF - EPS) / TILE);
    const r0 = Math.floor((cy - HALF) / TILE), r1 = Math.floor((cy + HALF - EPS) / TILE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) if (!map.isWalkable(c, r)) return true;
    }
    return false;
  }

  /** Moves along one axis; on collision snaps flush to the wall. Returns false if blocked. */
  moveAxis(axis, delta, map) {
    if (delta === 0) return true;
    const key = axis === 'x' ? 'px' : 'py';
    const next = this[key] + delta;
    const free = axis === 'x' ? !this.collides(next, this.py, map) : !this.collides(this.px, next, map);
    if (free) { this[key] = next; return true; }

    // Snap to the edge of the tile we would have entered (delta < 1 tile per frame).
    if (delta > 0) {
      const edge = Math.floor((next + HALF) / TILE) * TILE;
      this[key] = Math.max(this[key], edge - HALF - EPS);
    } else {
      const edge = (Math.floor((next - HALF) / TILE) + 1) * TILE;
      this[key] = Math.min(this[key], edge + HALF + EPS);
    }
    return false;
  }

  /**
   * When pushing straight into a wall while slightly misaligned with an open
   * gap, slide sideways toward the gap's centre line.
   */
  cornerAssist(axis, sign, dist, map) {
    const along = axis === 'x' ? 'py' : 'px';
    const centerTile = Math.floor(this[along] / TILE);
    const target = centerTile * TILE + TILE / 2;
    const offset = target - this[along];
    if (Math.abs(offset) < 0.5 || Math.abs(offset) > PLAYER.CORNER_ASSIST) return;

    const aheadCol = axis === 'x' ? this.tx + sign : centerTile;
    const aheadRow = axis === 'x' ? centerTile : this.ty + sign;
    if (!map.isWalkable(aheadCol, aheadRow)) return;

    const nudge = Math.sign(offset) * Math.min(dist, Math.abs(offset));
    this.moveAxis(axis === 'x' ? 'y' : 'x', nudge, map);
  }

  /** Updates tx/ty from the centre point and reports newly entered tiles. */
  trackTile(map) {
    const nx = Math.floor(this.px / TILE), ny = Math.floor(this.py / TILE);
    if (nx === this.tx && ny === this.ty) return [];

    const entered = [];
    if (nx !== this.tx && ny !== this.ty) {
      // Cut a corner in one frame: count the tile passed through as well.
      const viaX = map.isWalkable(nx, this.ty);
      const mid = viaX ? { x: nx, y: this.ty } : { x: this.tx, y: ny };
      entered.push({ ...mid, cost: map.stepCost(mid.x, mid.y) });
    }
    entered.push({ x: nx, y: ny, cost: map.stepCost(nx, ny) });

    for (const t of entered) this.stepsTaken += t.cost;
    this.tx = nx;
    this.ty = ny;
    return entered;
  }

  // ------------------------------------------------------------- drawing

  /** Draws the messenger. `carrying` = letters in the satchel. */
  draw(ctx, carrying = 0) {
    const cx = this.px, cy = this.py;
    // 2-frame walk bob: frame 1 lifts the body and swaps the legs.
    const bob = this.moving && this.frame === 1 ? -2 : 0;
    const legA = this.moving ? (this.frame === 0 ? 2 : -2) : 0;
    const side = this.dir === 'left' ? -1 : 1;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 12, 9, 4, 0, 0, Math.PI * 2); ctx.fill();

    // Legs
    ctx.fillStyle = COLORS.trousers;
    ctx.fillRect(cx - 5, cy + 4 + legA, 4, 7);
    ctx.fillRect(cx + 1, cy + 4 - legA, 4, 7);

    // Satchel: behind the body when walking away (up), in front otherwise.
    const drawSatchel = () => {
      ctx.fillStyle = COLORS.satchel;
      roundRect(ctx, cx + side * 5 - 5, cy - 1 + bob, 10, 9, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(cx + side * 5 - 5, cy + 2 + bob, 10, 1.5);   // flap
      if (carrying > 0) {
        ctx.fillStyle = COLORS.letter;
        ctx.fillRect(cx + side * 5 - 3, cy - 3 + bob, 6, 4);     // letter peeking out
      }
    };
    if (this.dir === 'up') drawSatchel();

    // Body + strap
    ctx.fillStyle = COLORS.uniform;
    roundRect(ctx, cx - 7, cy - 5 + bob, 14, 12, 4);
    ctx.fill();
    ctx.strokeStyle = COLORS.strap; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 6 * side, cy - 4 + bob);
    ctx.lineTo(cx + 6 * side, cy + 5 + bob);
    ctx.stroke();
    if (this.dir !== 'up') drawSatchel();

    // Head + cap with a brim pointing the way we face
    circle(ctx, cx, cy - 10 + bob, 6.5, COLORS.skin);
    ctx.fillStyle = COLORS.cap;
    ctx.beginPath(); ctx.arc(cx, cy - 11 + bob, 6.8, Math.PI, 0); ctx.fill();
    const brimX = { up: 0, down: 0, left: -6, right: 6 }[this.dir];
    ctx.fillRect(cx + brimX - 5, cy - 11 + bob + (this.dir === 'down' ? 2 : 0), 10, 2.5);

    // Eyes (none when facing away)
    ctx.fillStyle = '#222';
    if (this.dir === 'down') {
      ctx.fillRect(cx - 3, cy - 8 + bob, 1.8, 2);
      ctx.fillRect(cx + 1.5, cy - 8 + bob, 1.8, 2);
    } else if (this.dir !== 'up') {
      ctx.fillRect(cx + side * 3, cy - 8 + bob, 1.8, 2);
    }
  }
}
