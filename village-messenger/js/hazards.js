// hazards.js — patrolling guard dogs. Each dog walks a polyline rail back
// and forth at constant speed. Movement is fully deterministic, so players
// can learn the timing.

import { DOG_HIT_RADIUS, DOG_ALERT_RADIUS } from './config.js';

export class Dog {
  constructor({ path, speed = 3, offset = 0 }) {
    this.points = path;
    this.speed = speed;
    this.segLengths = [];
    for (let i = 1; i < path.length; i++) {
      this.segLengths.push(Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    }
    this.length = this.segLengths.reduce((a, b) => a + b, 0);
    this.s = offset % (2 * this.length || 1); // distance along the ping-pong loop
    this.vx = 1; this.vy = 0;                 // facing
    this.anim = 0;
    this.alert = false;
    this.place();
  }

  /** Sets x, y and facing from the loop distance s. */
  place() {
    const forward = this.s < this.length;
    let d = forward ? this.s : 2 * this.length - this.s;
    for (let i = 0; i < this.segLengths.length; i++) {
      const len = this.segLengths[i];
      if (d <= len || i === this.segLengths.length - 1) {
        const a = this.points[i], b = this.points[i + 1];
        const t = len ? Math.min(1, d / len) : 0;
        this.x = a.x + (b.x - a.x) * t;
        this.y = a.y + (b.y - a.y) * t;
        const sign = forward ? 1 : -1;
        this.vx = Math.sign(b.x - a.x) * sign;
        this.vy = Math.sign(b.y - a.y) * sign;
        return;
      }
      d -= len;
    }
  }

  update(dt, player) {
    if (this.length > 0) {
      this.s = (this.s + this.speed * dt) % (2 * this.length);
      this.place();
    }
    this.anim += dt * this.speed * 4;
    this.alert = this.distanceTo(player) < DOG_ALERT_RADIUS;
  }

  distanceTo(p) { return Math.hypot(this.x - p.x, this.y - p.y); }
  hits(player) { return this.distanceTo(player) < DOG_HIT_RADIUS; }
}
