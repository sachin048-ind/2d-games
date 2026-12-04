// debugpanel.js — F2 tuning panel: sliders that edit config.js values live.
//
// Every control writes straight into a tuning group from config.js (PLAYER,
// HAZARDS, TIMERS, ...). Because the game reads those groups when it needs
// them, most changes apply on the next frame; values marked "restart" (time
// limits, lives) apply when a level starts. "Reset" restores the defaults and
// "Log JSON" prints the current values so they can be pasted into config.js.
//
// The panel's DOM is only built the first time it is opened.

import {
  PLAYER, SPEED_MODIFIER, HAZARDS, TIMERS, LEVEL_TUNING, SCORE, TILE_TYPE, TUNABLE, resetTuning,
} from './config.js';

/** [label, target object, key, min, max, step, applies] */
const CONTROLS = [
  ['Movement'],
  ['Player speed (tiles/s)', PLAYER, 'SPEED', 2, 12, 0.1],
  ['Road speed ×', SPEED_MODIFIER, TILE_TYPE.ROAD, 0.5, 2, 0.05],
  ['Mud speed ×', SPEED_MODIFIER, TILE_TYPE.MUD, 0.1, 1.5, 0.05],
  ['Hazards'],
  ['Dog speed ×', HAZARDS, 'DOG_SPEED_SCALE', 0, 3, 0.05],
  ['Dog chase speed factor', HAZARDS, 'DOG_CHASE_FACTOR', 0.5, 3, 0.05],
  ['Dog chase radius (tiles)', HAZARDS, 'DOG_CHASE_RADIUS', 0, 10, 0.5],
  ['Dog give-up radius (tiles)', HAZARDS, 'DOG_GIVE_UP_RADIUS', 1, 14, 0.5],
  ['Cart speed ×', HAZARDS, 'CART_SPEED_SCALE', 0, 3, 0.05],
  ['Barricade period (s)', HAZARDS, 'ROADBLOCK_PERIOD', 2, 20, 0.5],
  ['Knockback (tiles)', HAZARDS, 'KNOCKBACK_TILES', 0, 3, 0.5],
  ['Penalties & timers'],
  ['Hit invulnerability (s)', TIMERS, 'HIT_INVULN', 0, 5, 0.1],
  ['Wrong-door penalty (s)', TIMERS, 'WRONG_DOOR_PENALTY', 0, 15, 0.5],
  ['L1 time limit (s)', LEVEL_TUNING[1], 'TIME_LIMIT', 20, 240, 1],
  ['L2 time limit (s)', LEVEL_TUNING[2], 'TIME_LIMIT', 20, 240, 1],
  ['L2 lives', LEVEL_TUNING[2], 'LIVES', 1, 9, 1, 'restart'],
  ['Scoring'],
  ['Points per delivery', SCORE, 'DELIVERY', 0, 500, 10],
  ['Time bonus per second', SCORE, 'TIME_BONUS_PER_SEC', 0, 50, 1],
  ['Safe Delivery bonus', SCORE, 'SAFE_DELIVERY', 0, 1000, 25],
];

export class DebugPanel {
  /**
   * @param host       element the panel is added to (the canvas stage)
   * @param onRestart  called by the "Restart level" button
   */
  constructor(host, { onRestart } = {}) {
    this.host = host;
    this.onRestart = onRestart;
    this.root = null;
    this.inputs = [];
  }

  get open() { return !!this.root && !this.root.hidden; }

  toggle() {
    if (!this.root) this.build();
    this.root.hidden = !this.root.hidden;
    if (this.open) this.refresh();
  }

  build() {
    const root = document.createElement('aside');
    root.className = 'debug-panel';
    root.hidden = true;
    root.innerHTML = '<h3>Tuning <kbd>F2</kbd></h3><p class="note">Live unless marked “restart”.</p>';

    for (const [label, target, key, min, max, step, applies] of CONTROLS) {
      if (!target) {
        const h = document.createElement('h4');
        h.textContent = label;
        root.append(h);
        continue;
      }
      const row = document.createElement('label');
      row.className = 'row';
      row.innerHTML = `<span class="name">${label}${applies ? ' <em>restart</em>' : ''}</span>`;
      const range = Object.assign(document.createElement('input'), { type: 'range', min, max, step });
      const number = Object.assign(document.createElement('input'), { type: 'number', min, max, step });
      const apply = (raw) => {
        const v = Number(raw);
        if (!Number.isFinite(v)) return;
        target[key] = v;
        range.value = v;
        number.value = v;
      };
      range.addEventListener('input', () => apply(range.value));
      number.addEventListener('change', () => apply(number.value));
      row.append(range, number);
      root.append(row);
      this.inputs.push({ target, key, range, number });
    }

    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.innerHTML = `
      <button type="button" data-do="reset">Reset</button>
      <button type="button" data-do="log">Log JSON</button>
      <button type="button" data-do="restart">Restart level</button>`;
    actions.addEventListener('click', (e) => {
      const what = e.target.closest('button')?.dataset.do;
      e.target.blur();
      if (what === 'reset') { resetTuning(); this.refresh(); }
      if (what === 'log') console.log('[Village Messenger] tuning', JSON.stringify(TUNABLE, null, 2));
      if (what === 'restart') this.onRestart?.();
    });
    root.append(actions);

    this.host.append(root);
    this.root = root;
  }

  /** Shows the current config values (e.g. after Reset). */
  refresh() {
    for (const { target, key, range, number } of this.inputs) {
      range.value = target[key];
      number.value = target[key];
    }
  }
}
