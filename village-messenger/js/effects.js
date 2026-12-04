// effects.js — short-lived visual feedback: toast messages, particle bursts,
// screen shake, floating texts, the big trip popup and state fade transitions. Owned by the Game; purely cosmetic (no gameplay state).

import { TILE, TIMERS, FX } from './config.js';
import { drawToast, drawParticles, drawBanner } from './renderer.js';

export class Effects {
  constructor() { this.reset(); }

  reset() {
    this.toast = null;      // { text, life }
    this.particles = [];
    this.floaters = [];     // rising "+100" texts: { x, y, text, color, life }
    this.banner = null;     // trip-result popup: { title, subtitle, color, life }
    this.fade = null;       // state transition: { t, duration, from, color }
    this.shake = 0;         // seconds of shake remaining
  }

  say(text, seconds = TIMERS.TOAST) { this.toast = { text, life: seconds }; }

  shakeScreen(seconds) { this.shake = Math.max(this.shake, seconds); }

  /** Confetti-like burst centred on a tile. */
  burst(tx, ty, color) {
    const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
    const n = FX.BURST_PARTICLES;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, speed = 60 + Math.random() * 80;
      this.particles.push({
        x: cx, y: cy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 40,
        life: 0.7, maxLife: 0.7, size: 4 + Math.random() * 3,
        color: i % 2 ? color : '#fff6d5',
      });
    }
  }

  /** Text that rises and fades above a tile (e.g. "+100" on delivery). */
  floatText(tx, ty, text, color = '#ffffff') {
    this.floaters.push({ x: tx * TILE + TILE / 2, y: ty * TILE - 6, text, color, life: 1.1, maxLife: 1.1 });
  }

  /** Large centred popup (e.g. "PERFECT ROUTE +150"); replaces any current one. */
  popup(title, subtitle = '', color = '#ffffff', seconds = 2.2) {
    this.banner = { title, subtitle, color, life: seconds, maxLife: seconds };
  }

  /**
   * Fade-in after a state change: a full-screen colour that starts at
   * opacity `from` and clears over `duration` seconds.
   */
  fadeIn(duration = 0.45, { from = 1, color = '#000000' } = {}) {
    this.fade = { t: 0, duration, from, color };
  }

  update(dt) {
    if (this.fade && (this.fade.t += dt) >= this.fade.duration) this.fade = null;
    if (this.banner && (this.banner.life -= dt) <= 0) this.banner = null;
    for (const f of this.floaters) { f.life -= dt; f.y -= 34 * dt; }
    this.floaters = this.floaters.filter((f) => f.life > 0);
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

  drawWorld(ctx) {
    drawParticles(ctx, this.particles);
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 2);
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  /** Drawn last, over the world and the HUD. */
  drawFade(ctx) {
    if (!this.fade) return;
    const k = 1 - this.fade.t / this.fade.duration;
    ctx.save();
    ctx.globalAlpha = this.fade.from * k * k;   // ease-out
    ctx.fillStyle = this.fade.color;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  drawScreen(ctx) {
    if (this.banner) drawBanner(ctx, this.banner);
    if (this.toast) drawToast(ctx, this.toast.text, Math.min(1, this.toast.life * 3));
  }
}
