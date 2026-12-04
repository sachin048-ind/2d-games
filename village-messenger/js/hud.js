// hud.js — DOM layer: HUD bar, overlay screens, the Post Office mail panel and the
// Restart button. The game calls these; clicks come back through onAction(action, data).

import { TIMERS } from './config.js';

const fmtTime = (s) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const pct = (e) => `${Math.round(e * 100)}%`;

/** A small CSS envelope in the letter's colour, showing the house number. */
const envelopeHTML = (letter, house) =>
  `<span class="envelope${letter.priority ? ' urgent' : ''}" style="--c:${letter.color}" title="No.${house.id} ${house.name}${letter.priority ? ' (urgent)' : ''}">${house.id}</span>`;

export class Hud {
  constructor(levels, onAction) {
    this.levels = levels;
    this.overlay = document.getElementById('overlay');
    this.panel = document.getElementById('mail-panel');
    this.hud = {
      level: document.getElementById('hud-level'),
      steps: document.getElementById('hud-steps'),
      par: document.getElementById('hud-par'),
      bag: document.getElementById('hud-bag'),
      delivered: document.getElementById('hud-delivered'),
      time: document.getElementById('hud-time'),
      timeLabel: document.getElementById('hud-time-label'),
      bites: document.getElementById('hud-bites'),
      score: document.getElementById('hud-score'),
      route: document.getElementById('hud-route'),
      mute: document.getElementById('hud-mute'),
    };
    this.cache = {};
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
    this.hud.mute.addEventListener('click', dispatch);
    // The Restart button below the canvas is bound by the Input manager
    // (it fires the "restart" action), not here.
  }

  /** Writes text only when it changed (cheap to call every frame). */
  set(key, el, value, html = false) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    if (html) el.innerHTML = value; else el.textContent = value;
  }

  updateHUD(s, muted) {
    if (!s) return;
    const { level, mail, map } = s;
    this.set('level', this.hud.level, `${level.id} · ${level.name}`);
    this.set('steps', this.hud.steps, String(s.steps));
    this.set('par', this.hud.par, level.showPar ? String(s.optimal.cost) : '???');
    // Satchel: one coloured envelope per carried letter, dashed slots for free space.
    const chips = Array.from({ length: mail.capacity }, (_, i) => {
      const l = mail.carried[i];
      if (!l) return '<span class="envelope empty"></span>';
      return envelopeHTML(l, map.house(l.targetHouseId));
    }).join('');
    this.set('bag', this.hud.bag, chips, true);
    this.set('delivered', this.hud.delivered, `${mail.deliveredCount}/${mail.letters.length}`);
    if (level.timeLimit) {
      const left = level.timeLimit - s.elapsed;
      this.set('timeLabel', this.hud.timeLabel, 'Time left');
      this.set('time', this.hud.time, fmtTime(left));
      this.hud.time.classList.toggle('danger', left <= TIMERS.DANGER);
    } else {
      this.set('timeLabel', this.hud.timeLabel, 'Time');
      this.set('time', this.hud.time, fmtTime(s.elapsed));
      this.hud.time.classList.remove('danger');
    }
    this.set('bites', this.hud.bites, String(s.bites));
    this.set('score', this.hud.score, String(s.score));
    const avg = s.trips.averageEfficiency;
    this.set('route', this.hud.route, avg === null ? '—' : pct(avg));
    this.set('mute', this.hud.mute, muted ? '🔇' : '🔊');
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
        <div class="level-list">${buttons}</div>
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

  showResults(level, r, isNewBest, hasNext) {
    this.show(`
      <div class="card results">
        <p class="eyebrow">Level ${level.id} complete</p>
        <div class="grade grade-${r.grade}">${r.grade}</div>
        <p class="grade-label">${r.gradeLabel}${isNewBest ? ' · <span class="new-best">New best!</span>' : ''}</p>
        <table class="stats">
          <tr><th>Your steps</th><td>${r.steps}</td></tr>
          <tr><th>Par (shortest)</th><td>${r.par}</td></tr>
          <tr><th>Efficiency</th><td>${pct(r.efficiency)}</td></tr>
          <tr><th>Time</th><td>${fmtTime(r.elapsed)}</td></tr>
          <tr><th>Dog bites</th><td>${r.bites}</td></tr>
          ${r.tripCount ? `<tr><th>Avg trip efficiency</th><td>${pct(r.tripEfficiency)} (${r.tripCount} trip${r.tripCount > 1 ? 's' : ''})</td></tr>` : ''}
          <tr class="sub"><th>Deliveries</th><td>+${r.deliveryScore}</td></tr>
          ${r.tripBonus ? `<tr class="sub"><th>Route bonuses</th><td>+${r.tripBonus}</td></tr>` : ''}
          <tr class="sub"><th>Efficiency bonus</th><td>+${r.efficiencyBonus}</td></tr>
          ${r.timeBonus ? `<tr class="sub"><th>Time bonus</th><td>+${r.timeBonus}</td></tr>` : ''}
          ${r.bites ? `<tr class="sub"><th>Bite penalty</th><td>−${r.bitePenalty}</td></tr>` : ''}
          <tr class="total"><th>Score</th><td>${r.score}</td></tr>
        </table>
        <p class="legend"><span class="sw optimal"></span>Optimal route <span class="sw yours"></span>Your route</p>
        <div class="actions vertical">
          <button class="primary" data-action="${hasNext ? 'next' : 'title'}">${hasNext ? 'Next level' : 'Finish'} <kbd>Enter</kbd></button>
          <button data-action="restart">Retry <kbd>R</kbd></button>
        </div>
      </div>`, 'side');
  }

  showTimeUp(level, mail) {
    this.show(`
      <div class="card small">
        <p class="eyebrow">Level ${level.id}</p>
        <h2>Time's up!</h2>
        <p>You delivered ${mail.deliveredCount} of ${mail.letters.length} letters. The village is still waiting…</p>
        <div class="actions vertical">
          <button class="primary" data-action="restart">Try again <kbd>Enter</kbd></button>
          <button data-action="title">Quit to title <kbd>Esc</kbd></button>
        </div>
      </div>`);
  }

  showVictory(progress) {
    const rows = this.levels.map((lv) => {
      const b = progress.best[lv.id];
      return `<tr><th>${lv.name}</th><td>${b ? `${b.grade} · ${pct(b.efficiency)} · ${b.score}` : '—'}</td></tr>`;
    }).join('');
    this.show(`
      <div class="card">
        <p class="eyebrow">All rounds complete</p>
        <h2>The village thanks you!</h2>
        <p>Every letter reached its home. Can you get an <b>S</b> on every level?</p>
        <table class="stats">${rows}</table>
        <div class="actions"><button class="primary" data-action="title">Back to title <kbd>Enter</kbd></button></div>
      </div>`);
  }
}
