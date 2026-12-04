// player.js — the messenger. Grid-based movement with smooth tweening:
// one tile per move, so every move is exactly one counted "step".

import { DIRS, PLAYER_SPEED } from './config.js';

export class Player {
  constructor(x, y) { this.reset(x, y); this.dir = 'down'; }

  /** Snap to a tile (spawn / bite teleport). */
  reset(x, y) {
    this.tx = x; this.ty = y;          // logical tile
    this.x = x; this.y = y;            // rendered position (tile units)
    this.fromX = x; this.fromY = y;
    this.moving = false;
    this.progress = 0;
    this.duration = 0;
    this.walk = 0;                     // walk-cycle phase for animation
    this.invuln = 0;
  }

  /** Starts a one-tile move if the target is walkable. Returns success. */
  tryMove(dir, map) {
    this.dir = dir;
    const { dx, dy } = DIRS[dir];
    const nx = this.tx + dx, ny = this.ty + dy;
    if (!map.isWalkable(nx, ny)) return false;
    this.fromX = this.tx; this.fromY = this.ty;
    this.tx = nx; this.ty = ny;
    this.moving = true;
    this.progress = 0;
    // Speed depends on the tile being entered: road 1.2x, grass 1x, mud 0.5x.
    this.duration = 1 / (PLAYER_SPEED * map.getSpeedModifier(nx, ny));
    return true;
  }

  /** Advances the tween. Returns true on the frame the player lands on a tile. */
  update(dt) {
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (!this.moving) return false;
    this.progress += dt / this.duration;
    this.walk += dt * 14;
    if (this.progress >= 1) {
      this.moving = false;
      this.x = this.tx; this.y = this.ty;
      return true;
    }
    this.x = this.fromX + (this.tx - this.fromX) * this.progress;
    this.y = this.fromY + (this.ty - this.fromY) * this.progress;
    return false;
  }
}
