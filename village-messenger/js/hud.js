// hud.js — everything the player reads:
//   - the canvas TOP BAR (level, score, timer, lives, satchel, deliveries,
//     route efficiency, steps), drawn every frame
//   - DOM overlay screens, the Post Office mail panel and the mute button
//
// Separation of concerns for the top bar:
//   buildHudView(session, clock)  reads game state and computes every value
//                                 to display (text, colours, danger, pulse)
//   drawTopBar(ctx, view)         draws that snapshot; no game logic at all
//
// Floating popup texts (+100, PERFECT ROUTE, -3s Wrong House) live in
// effects.js; the game spawns them from events.

import { CANVAS_W, TIMERS, font } from './config.js';
import { roundRect, circle } from './renderer.js';

export const TOP_BAR_H = 32;   // covers the tree border row exactly

const pad2 = (n) => String(n).padStart(2, '0');
/** Seconds -> "mm:ss" (rounded up, so 0:00 only when time is really out). */
const mmss = (sec) => {
  const t = Math.max(0, Math.ceil(sec));
  return `${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`;
};
const pct = (e) => `${Math.round(e * 100)}%`;

/** A small CSS envelope in the letter's colour, showing the house number. */
const envelopeHTML = (letter, house) =>
  `<span class="envelope${letter.priority ? ' urgent' : ''}" style="--c:${letter.color}" title="No.${house.id} ${house.name}${letter.priority ? ' (urgent)' : ''}">${house.id}</span>`;

// ====================================================================
// Top bar: view model (state -> display values)
// ====================================================================

/**
 * Snapshot of everything the top bar shows. All decisions (formatting,
 * danger state, pulse phase, slot colours) happen here, not in drawing.
 */
export function buildHudView(s, clock) {
  const { level, mail, map } = s;
  const timed = level.timeLimit > 0;
  const seconds = timed ? level.timeLimit - s.elapsed : s.elapsed;
  const danger = timed && seconds <= TIMERS.DANGER;
  const avg = s.trips.averageEfficiency;

  return {
    level: `L${level.id} · ${level.name}`,
    score: String(s.score),
    timer: {
      label: s.tutorial?.pausesTimer ? 'TIME · PAUSED' : timed ? 'TIME LEFT' : 'TIME',
      text: mmss(seconds),
      danger,
      pulse: danger ? (Math.sin(clock * 9) + 1) / 2 : 0,   // 0..1
    },
    lives: level.lives ? { current: s.lives, max: level.lives } : null,
    satchel: Array.from({ length: mail.capacity }, (_, i) => {
      const letter = mail.carried[i];
      if (!letter) return null;
      return { color: letter.color, number: map.house(letter.targetHouseId).id, urgent: letter.priority };
    }),
    deliveries: `${mail.deliveredCount}/${mail.letters.length}`,
    route: avg === null ? '—' : pct(avg),
    steps: level.showPar ? `${s.steps} / ${s.optimal.cost}` : String(s.steps),
    stepsLabel: level.showPar ? 'STEPS / PAR' : 'STEPS',
  };
}

// ====================================================================
// Top bar: drawing (view -> pixels)
// ====================================================================

// Contrast: a near-opaque bar so text stays readable over bright grass and
// roofs (labels ≈ 9:1, values ≈ 15:1 against the bar).
const BAR = {
  bg: 'rgba(16, 12, 9, 0.86)',
  line: 'rgba(255, 213, 74, 0.35)',
  label: 'rgba(243, 233, 214, 0.82)',
  value: '#fffaf0',
  danger: '#ff5a4a',
  heart: '#e8413a',
  heartEmpty: 'rgba(255, 255, 255, 0.22)',
};

// Column x positions (left edges) across the 960px bar.
const COL = { level: 12, score: 236, time: 330, lives: 430, satchel: 522, deliveries: 640, route: 730, steps: 822 };

function label(ctx, text, x) {
  ctx.font = font(9, 700);
  ctx.fillStyle = BAR.label;
  ctx.fillText(text, x, 9);
}

function value(ctx, text, x, color = BAR.value, y = 22) {
  ctx.font = font(14, 700);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function heart(ctx, x, y, filled) {
  ctx.fillStyle = filled ? BAR.heart : BAR.heartEmpty;
  ctx.beginPath();
  ctx.moveTo(x, y + 3);
  ctx.bezierCurveTo(x, y - 1, x - 6, y - 1, x - 6, y + 3);
  ctx.bezierCurveTo(x - 6, y + 6, x - 2, y + 8, x, y + 10);
  ctx.bezierCurveTo(x + 2, y + 8, x + 6, y + 6, x + 6, y + 3);
  ctx.bezierCurveTo(x + 6, y - 1, x, y - 1, x, y + 3);
  ctx.fill();
}

function envelope(ctx, x, y, slot) {
  const w = 24, h = 16;
  if (!slot) {
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 2);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }
  ctx.fillStyle = slot.color;
  roundRect(ctx, x, y, w, h, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';           // flap
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x + 1, y + 1); ctx.lineTo(x + w / 2, y + h / 2); ctx.lineTo(x + w - 1, y + 1); ctx.stroke();
  ctx.font = font(9, 800);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(String(slot.number), x + w / 2, y + h - 3);
  ctx.textAlign = 'left';
  if (slot.urgent) circle(ctx, x + w - 3, y + h - 3, 2.5, '#ff2a1f');
}

/** Draws the semi-transparent top bar from a buildHudView() snapshot. */
export function drawTopBar(ctx, view) {
  ctx.save();
  ctx.fillStyle = BAR.bg;
  ctx.fillRect(0, 0, CANVAS_W, TOP_BAR_H);
  ctx.fillStyle = BAR.line;
  ctx.fillRect(0, TOP_BAR_H - 1, CANVAS_W, 1);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Level name (single line, vertically centred)
  ctx.font = font(15, 800);
  ctx.fillStyle = BAR.value;
  ctx.fillText(view.level, COL.level, 21);

  label(ctx, 'SCORE', COL.score);
  value(ctx, view.score, COL.score);

  // Timer: red, scaling and glowing with the pulse in the danger window.
  label(ctx, view.timer.label, COL.time);
  if (view.timer.danger) {
    const scale = 1 + view.timer.pulse * 0.12;
    ctx.save();
    ctx.translate(COL.time, 22);
    ctx.scale(scale, scale);
    ctx.shadowColor = BAR.danger;
    ctx.shadowBlur = 4 + view.timer.pulse * 8;
    value(ctx, view.timer.text, 0, BAR.danger, 0);
    ctx.restore();
  } else {
    value(ctx, view.timer.text, COL.time);
  }

  if (view.lives) {
    label(ctx, 'LIVES', COL.lives);
    for (let i = 0; i < view.lives.max; i++) heart(ctx, COL.lives + 6 + i * 16, 14, i < view.lives.current);
  }

  label(ctx, 'SATCHEL', COL.satchel);
  view.satchel.forEach((slot, i) => envelope(ctx, COL.satchel + i * 28, 12, slot));

  label(ctx, 'DELIVERED', COL.deliveries);
  value(ctx, view.deliveries, COL.deliveries);

  label(ctx, 'ROUTE', COL.route);
  value(ctx, view.route, COL.route);

  label(ctx, view.stepsLabel, COL.steps);
  value(ctx, view.steps, COL.steps);

  ctx.restore();
}

export class Hud {
  constructor(levels, onAction) {
    this.levels = levels;
    this.overlay = document.getElementById('overlay');
    this.panel = document.getElementById('mail-panel');
    this.muteBtn = document.getElementById('mute-btn');
    this.mutedShown = null;
    this.panelKey = null;

    const dispatch = (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      // Drop focus so later Space/Enter presses don't re-click this button.
      el.blur();
      onAction(el.dataset.action, el.dataset);
    };
    this.overlay.addEventListener('click', dispatch);
    this.panel.addEventListener('click', dispatch);
    this.muteBtn.addEventListener('click', dispatch);
    // The Restart button below the canvas is bound by the Input manager
    // (it fires the "restart" action), not here.
  }

  /** Mute button label, from game state. */
  updateControls(muted) {
    if (this.mutedShown === muted) return;
    this.mutedShown = muted;
    this.muteBtn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
  }

  // ------------------------------------------------------------- mail panel

  showMailPanel(mail, map) {
    const key = mail.letters.map((l) => l.state[0]).join('');
    if (this.panelKey === key && !this.panel.hidden) return;
    this.panelKey = key;
    // Queue order (urgent first); carried letters stay listed so they can be put back.
    const rows = mail.undelivered.map((l, i) => {
      const h = map.house(l.targetHouseId);
      const carried = l.state === 'carried';
      return `<button class="letter ${carried ? 'in-bag' : ''}" data-action="toggle" data-index="${i}">
        <kbd>${i + 1}</kbd>${envelopeHTML(l, h)}
        <span class="who">No.${h.id} ${h.name}${l.priority ? ' <em class="urgent">URGENT</em>' : ''}</span>
        <span class="where">${carried ? 'satchel' : 'queue'}</span>
      </button>`;
    }).join('');
    this.panel.innerHTML = `
      <h3>Post Office</h3>
      <p class="cap">Satchel ${mail.carried.length}/${mail.capacity}</p>
      <div class="letters">${rows || '<p class="none">All letters sent out.</p>'}</div>
      <p class="hint"><kbd>E</kbd> take next from queue · <kbd>1</kbd>–<kbd>${Math.max(1, mail.undelivered.length)}</kbd> pick / put back</p>`;
    this.panel.hidden = false;
  }

  hideMailPanel() {
    this.panel.hidden = true;
    this.panelKey = null;
  }

  // --------------------------------------------------------------- overlays

  show(html, variant = '') {
    this.overlay.className = `overlay ${variant}`;
    this.overlay.innerHTML = html;
    this.overlay.hidden = false;
  }

  hide() { this.overlay.hidden = true; this.overlay.innerHTML = ''; }

  showTitle(progress) {
    const buttons = this.levels.map((lv, i) => {
      const locked = i + 1 > progress.unlocked;
      const best = progress.best[lv.id];
      const bestText = best ? `Best: ${best.grade} · ${pct(best.efficiency)} · ${best.score} pts` : locked ? 'Locked — clear the previous level' : 'Not played yet';
      return `<button class="level-btn" data-action="start" data-level="${i}" ${locked ? 'disabled' : ''}>
        <span class="lv-num">${lv.id}</span>
        <span class="lv-info"><strong>${lv.name}</strong> <em class="tag ${lv.tag.toLowerCase()}">${lv.tag}</em><small>${bestText}</small></span>
      </button>`;
    }).join('');
    this.show(`
      <div class="card title-card">
        <div class="logo" aria-hidden="true"><span></span></div>
        <h1>Village Messenger</h1>
        <p class="tagline">Deliver every letter. Waste no steps.</p>
        <section class="how-to" aria-label="How to play">
          <h2>How to play</h2>
          <ol>
            <li><b>Pick up</b>: stand on the Post Office doormat and press <kbd>E</kbd> (your satchel holds 3).</li>
            <li><b>Deliver</b>: follow the coloured envelope to the matching house and press <kbd>E</kbd> at its door.</li>
            <li><b>Plan</b>: fewer steps = better score. Hold <kbd>Shift</kbd> to see targets and distances.</li>
            <li><b>Survive</b>: in Level 2, dogs and carts cost a life and make you drop a letter.</li>
          </ol>
          <p class="keys"><kbd>WASD</kbd>/<kbd>Arrows</kbd> move · <kbd>E</kbd> interact · <kbd>P</kbd> pause · <kbd>R</kbd> restart · <kbd>M</kbd> mute</p>
        </section>
        <div class="level-list">${buttons}</div>
        ${progress.highScore ? `<p class="high-score">High score: <b>${progress.highScore}</b></p>` : ''}
        <p class="press-start">Press <kbd>ENTER</kbd> to start</p>
        ${progress.unlocked > 1 ? '<p class="hint">or press <kbd>2</kbd> for Level 2</p>' : ''}
      </div>`);
  }

  showIntro(level, par) {
    const items = level.intro.map((t) => `<li>${t}</li>`).join('');
    const parLine = level.showPar ? `<p class="par-line">Par for this level: <b>${par} steps</b></p>` : '';
    this.show(`
      <div class="card">
        <p class="eyebrow">Level ${level.id} · ${level.tag}</p>
        <h2>${level.name}</h2>
        <ul class="intro">${items}</ul>
        ${parLine}
        <div class="actions">
          <button class="primary" data-action="play">Start delivering <kbd>Enter</kbd></button>
          <button data-action="title">Back <kbd>Esc</kbd></button>
        </div>
      </div>`);
  }

  showPause() {
    this.show(`
      <div class="card small">
        <h2>Paused</h2>
        <div class="actions vertical">
          <button class="primary" data-action="resume">Resume <kbd>P</kbd></button>
          <button data-action="restart">Restart level <kbd>R</kbd></button>
          <button data-action="title">Quit to title <kbd>Q</kbd></button>
        </div>
      </div>`);
  }

  /**
   * LEVEL_COMPLETE. `r` comes from evaluateRun(); `run` = { total, highScore,
   * newHigh } for the whole run so far.
   */
  showResults(level, r, { isNewBest, hasNext, nextName, run }) {
    const next = hasNext ? `Press <kbd>ENTER</kbd> for Level ${level.id + 1}${nextName ? `: ${nextName}` : ''}` : 'Press <kbd>ENTER</kbd> to finish';
    this.show(`
      <div class="card results">
        <p class="eyebrow">Level ${level.id} complete</p>
        <div class="grade grade-${r.grade}">${r.grade}</div>
        <p class="grade-label">${r.gradeLabel}${isNewBest ? ' · <span class="new-best">New level best!</span>' : ''}</p>
        <table class="stats">
          <tr><th>Deliveries</th><td>${r.deliveries} × 100 = +${r.deliveryScore}</td></tr>
          ${r.tripBonus ? `<tr><th>Route bonuses</th><td>+${r.tripBonus}</td></tr>` : ''}
          <tr><th>Avg trip efficiency</th><td>${r.tripEfficiency === null ? '—' : pct(r.tripEfficiency)}</td></tr>
          <tr><th>Steps / Par</th><td>${r.steps} / ${r.par} → +${r.efficiencyBonus}</td></tr>
          ${r.timeLimit ? `<tr><th>Time left bonus</th><td>${mmss(r.timeLeft)} × 10 = +${r.timeBonus}</td></tr>` : ''}
          ${r.bites ? `<tr><th>Hazard hits</th><td>${r.bites} → −${r.bitePenalty}</td></tr>` : ''}
          ${r.safeBonus ? `<tr><th>Safe Delivery</th><td>no lives lost → +${r.safeBonus}</td></tr>` : ''}
          <tr class="total"><th>Level score</th><td>${r.score}</td></tr>
          <tr class="sub"><th>Run total</th><td>${run.total}${run.newHigh ? ' · <span class="new-best">New high score!</span>' : ''}</td></tr>
        </table>
        <p class="legend"><span class="sw optimal"></span>Optimal route <span class="sw yours"></span>Your route</p>
        <p class="press-start">${next}</p>
        <div class="actions vertical">
          <button class="primary" data-action="next">${hasNext ? 'Next level' : 'Finish'} <kbd>Enter</kbd></button>
          <button data-action="restart">Replay level <kbd>R</kbd></button>
        </div>
      </div>`, 'side');
  }

  /** GAME_OVER: reason 'time' (clock hit 0) or 'lives' (no hearts left). */
  showGameOver(level, mail, { reason, finalScore, highScore, newHigh }) {
    const title = reason === 'lives' ? 'Out of lives!' : "Time's up!";
    const why = reason === 'lives'
      ? 'The dogs and carts got the better of you: no lives left.'
      : 'The timer reached 0:00 before every letter was delivered.';
    this.show(`
      <div class="card small">
        <p class="eyebrow">Game over · Level ${level.id}</p>
        <h2>${title}</h2>
        <p>${why}<br>Delivered ${mail.deliveredCount} of ${mail.letters.length} letters.</p>
        <table class="stats">
          <tr class="total"><th>Final score</th><td>${finalScore}</td></tr>
          <tr class="sub"><th>High score</th><td>${highScore}${newHigh ? ' · <span class="new-best">New!</span>' : ''}</td></tr>
        </table>
        <p class="press-start">Press <kbd>R</kbd> to restart</p>
        <div class="actions vertical">
          <button class="primary" data-action="restart">Restart from Level 1 <kbd>R</kbd></button>
          <button data-action="title">Quit to title <kbd>Esc</kbd></button>
        </div>
      </div>`);
  }

  /** VICTORY after the last level: run total, star rating and per-level scores. */
  showVictory({ total, stars, results, highScore, newHigh }) {
    const starRow = [1, 2, 3].map((n) => `<span class="star ${n <= stars ? 'on' : ''}">★</span>`).join('');
    const rows = this.levels.map((lv, i) => {
      const r = results[i];
      return `<tr><th>${lv.name}</th><td>${r ? `${r.grade} · ${pct(r.efficiency)} · ${r.score}` : '—'}</td></tr>`;
    }).join('');
    this.show(`
      <div class="card victory">
        <p class="eyebrow">All rounds complete</p>
        <h2>The village thanks you!</h2>
        <div class="stars" aria-label="${stars} of 3 stars">${starRow}</div>
        <p class="star-note">Stars rate route efficiency and time left across the run.</p>
        <table class="stats">
          ${rows}
          <tr class="total"><th>Total score</th><td>${total}</td></tr>
          <tr class="sub"><th>High score</th><td>${highScore}${newHigh ? ' · <span class="new-best">New!</span>' : ''}</td></tr>
        </table>
        <p class="press-start">Press <kbd>R</kbd> to play again</p>
        <div class="actions">
          <button class="primary" data-action="restart">Play again <kbd>R</kbd></button>
          <button data-action="title">Title <kbd>Esc</kbd></button>
        </div>
      </div>`);
  }
}
