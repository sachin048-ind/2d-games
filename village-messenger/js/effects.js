// effects.js — short-lived visual feedback: toast messages, particle bursts
// and screen shake. Owned by the Game; purely cosmetic (no gameplay state).

import { TILE, TIMERS } from './config.js';
import { drawToast, drawParticles } from './renderer.js';

export class Effects {
  constructor() { this.reset(); }

  reset() {
    this.toast = null;      // { text, life }
    this.particles = [];
    this.shake = 0;         // seconds of shake remaining
  }

  say(text, seconds = TIMERS.TOAST) { this.toast = { text, life: seconds }; }

  shakeScreen(seconds) { this.shake = Math.max(this.shake, seconds); }

  /** Confetti-like burst centred on a tile. */
  burst(tx, ty, color) {
    const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, speed = 60 + Math.random() * 80;
      this.particles.push({
        x: cx, y: cy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 40,
        life: 0.7, maxLife: 0.7, size: 4 + Math.random() * 3,
        color: i % 2 ? color : '#fff6d5',
      });
    }
  }

  update(dt) {
    if (this.toast && (this.toast.life -= dt) <= 0) this.toast = null;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt);
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt; // gravity
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  /** Applies shake to the world transform (call inside ctx.save()). */
  applyShake(ctx) {
    if (this.shake <= 0) return;
    const m = this.shake * 14;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  drawWorld(ctx) { drawParticles(ctx, this.particles); }

  drawScreen(ctx) {
    if (this.toast) drawToast(ctx, this.toast.text, Math.min(1, this.toast.life * 3));
  }
}
