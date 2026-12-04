// game.js — the Game: main loop, state machine, level sessions and rules.
//
// Loop: requestAnimationFrame with delta time clamped to MAX_DT (50 ms), so
// a background tab or hitch never teleports the player or the dogs.
//
// State machine: each state is an object with enter(params), update(dt),
// render(ctx) and exit(). Game.changeState() calls exit() on the old state
// and then enter() on the new one.
//
//   MENU ──Enter──▶ TUTORIAL (level briefing) ──Enter──▶ PLAYING ◀──P──▶ PAUSED
//                                                          │
//                     all letters delivered + back at office ─▶ LEVEL_COMPLETE ─▶ TUTORIAL (next level)
//                                                          │                    └▶ VICTORY (after last level)
//                                               timer runs out ─▶ GAME_OVER ─▶ TUTORIAL (retry)
//
// A "session" holds everything for one attempt at one level; restarting a
// level simply builds a fresh session.

import { CANVAS_W, CANVAS_H, COLORS, TIMERS, MAX_DT, BITE_PENALTY_STEPS } from './config.js';
import level1 from './levels/level1.js';
import level2 from './levels/level2.js';
import { TileMap } from './map.js';
import { computeOptimalRoute } from './pathfinding.js';
import { Player } from './player.js';
import { Dog } from './hazards.js';
import { MailBag } from './letters.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Effects } from './effects.js';
import { evaluateRun } from './scoring.js';
import { loadProgress, saveProgress } from './storage.js';
import { sfx, setMuted, isMuted } from './audio.js';
import {
  getStaticLayer, drawWaterShimmer, drawDoorMarker, drawDog, drawRoute,
} from './renderer.js';

export const LEVELS = [level1, level2];

export const STATE = Object.freeze({
  MENU: 'MENU',
  TUTORIAL: 'TUTORIAL',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY',
});

// ======================================================================
// States
// ======================================================================
// Every state receives the Game instance (g) and uses its shared services:
// g.input, g.hud, g.fx, g.session, g.renderWorld(), g.changeState().

function createStates(g) {
  return {
    // ------------------------------------------------------------- MENU
    [STATE.MENU]: {
      enter() {
        g.session = g.createSession(0); // backdrop behind the title card
        g.fx.reset();
        g.hud.hideMailPanel();
        g.hud.showTitle(g.progress);
      },
      update() {
        const I = g.input;
        if (I.wasPressed('confirm', 'interact', 'slot1')) g.startLevel(0);
        else if (I.wasPressed('slot2')) g.startLevel(1);
      },
      render(ctx) { g.renderWorld(ctx); },
      exit() { g.hud.hide(); },
    },

    // --------------------------------------------------------- TUTORIAL
    // Briefing before each level: full how-to-play on Level 1, hazard
    // rundown on Level 2. A fresh session is built here.
    [STATE.TUTORIAL]: {
      enter({ levelIndex = 0 } = {}) {
        g.session = g.createSession(levelIndex);
        g.fx.reset();
        g.hud.hideMailPanel();
        g.hud.showIntro(g.session.level, g.session.optimal.cost);
      },
      update() {
        const I = g.input;
        if (I.wasPressed('confirm', 'interact')) g.changeState(STATE.PLAYING);
        else if (I.wasPressed('back')) g.changeState(STATE.MENU);
      },
      render(ctx) { g.renderWorld(ctx); },
      exit() { g.hud.hide(); },
    },

    // ---------------------------------------------------------- PLAYING
    [STATE.PLAYING]: {
      enter() {
        if (g.session.level.tutorial) g.hint('start', `Pick your letters: press 1–${g.session.mail.letters.length} (or E / Space for all).`);
      },
      update(dt) { g.updatePlaying(dt); },
      render(ctx) {
        g.renderWorld(ctx, { markers: true });
        g.fx.drawScreen(ctx);
      },
      exit() { g.hud.hideMailPanel(); },
    },

    // ----------------------------------------------------------- PAUSED
    [STATE.PAUSED]: {
      enter() {
        g.input.clear(); // forget held movement keys
        g.hud.showPause();
      },
      update() {
        const I = g.input;
        if (I.wasPressed('pause', 'back')) g.changeState(STATE.PLAYING);
        else if (I.wasPressed('quit')) g.changeState(STATE.MENU);
      },
      render(ctx) { g.renderWorld(ctx, { markers: true }); },
      exit() { g.hud.hide(); },
    },

    // --------------------------------------------------- LEVEL_COMPLETE
    [STATE.LEVEL_COMPLETE]: {
      enter() {
        const s = g.session;
        const r = evaluateRun({
          steps: s.steps, par: s.optimal.cost, elapsed: s.elapsed,
          timeLimit: s.level.timeLimit, bites: s.bites,
        });
        g.result = r;

        const prev = g.progress.best[s.level.id];
        const isNewBest = !prev || r.score > prev.score;
        if (isNewBest) g.progress.best[s.level.id] = { grade: r.grade, efficiency: r.efficiency, score: r.score };
        g.progress.unlocked = Math.max(g.progress.unlocked, Math.min(LEVELS.length, s.index + 2));
        saveProgress(g.progress);

        sfx.complete();
        g.hud.showResults(s.level, r, isNewBest, s.index + 1 < LEVELS.length);
      },
      update() {
        const I = g.input;
        if (I.wasPressed('confirm')) g.nextLevel();
        else if (I.wasPressed('back')) g.changeState(STATE.MENU);
      },
      render(ctx) { g.renderWorld(ctx, { routes: true }); },
      exit() { g.hud.hide(); },
    },

    // -------------------------------------------------------- GAME_OVER
    // Reached when a timed level's clock runs out.
    [STATE.GAME_OVER]: {
      enter() {
        sfx.fail();
        g.hud.showTimeUp(g.session.level, g.session.mail);
      },
      update() {
        const I = g.input;
        if (I.wasPressed('confirm')) g.restart();
        else if (I.wasPressed('back')) g.changeState(STATE.MENU);
      },
      render(ctx) { g.renderWorld(ctx); },
      exit() { g.hud.hide(); },
    },

    // ---------------------------------------------------------- VICTORY
    [STATE.VICTORY]: {
      enter() { g.hud.showVictory(g.progress); },
      update() {
        if (g.input.wasPressed('confirm', 'back')) g.changeState(STATE.MENU);
      },
      render(ctx) { g.renderWorld(ctx); },
      exit() { g.hud.hide(); },
    },
  };
}

// ======================================================================
// Game
// ======================================================================

export class Game {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.input = new Input();
    this.input.bindButton(document.getElementById('restart-btn'), 'restart');
    this.hud = new Hud(LEVELS, (action, data) => this.handleAction(action, data));
    this.fx = new Effects();
    this.progress = loadProgress();
    setMuted(!!this.progress.muted);

    this.clock = 0;          // global animation clock (seconds)
    this.session = null;
    this.result = null;

    // Debug overlay (F3)
    this.debug = false;
    this.fps = 0;
    this.fpsFrames = 0;
    this.fpsTimer = 0;
    this.lastFrameMs = 0;

    this.states = createStates(this);
    this.stateName = null;
    this.state = null;
    this.changeState(STATE.MENU);
  }

  // -------------------------------------------------------------- main loop

  /** Starts the requestAnimationFrame loop. */
  start() {
    let last = null;
    const frame = (now) => {
      const rawDt = last === null ? 0 : (now - last) / 1000;
      last = now;
      this.trackFps(rawDt);
      this.update(Math.min(rawDt, MAX_DT)); // clamp to 50 ms
      this.render();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  trackFps(rawDt) {
    this.lastFrameMs = rawDt * 1000;
    this.fpsFrames++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }
  }

  changeState(name, params = {}) {
    this.state?.exit();
    this.stateName = name;
    this.state = this.states[name];
    this.state.enter(params);
  }

  is(name) { return this.stateName === name; }

  update(dt) {
    this.clock += dt;
    this.fx.update(dt);
    const I = this.input;

    // Global actions, available in every state.
    if (I.wasPressed('mute')) this.toggleMute();
    if (I.wasPressed('debug')) this.debug = !this.debug;

    // Restart (R key or the HTML Restart button) works from any state.
    if (I.wasPressed('restart')) this.restart();
    else this.state.update(dt);

    if (this.session) this.hud.updateHUD(this.session, isMuted());
    I.endFrame();
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.state.render(ctx);
    if (this.debug) this.renderDebug(ctx);
  }

  // --------------------------------------------------------------- sessions

  createSession(index) {
    const level = LEVELS[index];
    const map = new TileMap(level.grid, level.houses);
    const office = map.office.door;
    const doors = level.letters.map((id) => map.house(id).door);
    const optimal = computeOptimalRoute(map, office, office, doors, level.capacity);
    if (!optimal.reachable) console.warn(`Level ${level.id}: some doorstep is unreachable`);
    return {
      index, level, map, optimal,
      staticLayer: getStaticLayer(level.id, map), // built once per level
      player: new Player(office.x, office.y),
      mail: new MailBag(level.letters, level.capacity),
      dogs: level.dogs.map((d) => new Dog(d)),
      steps: 0,
      bites: 0,
      elapsed: 0,
      trail: [[{ x: office.x, y: office.y }]],
      hintsShown: new Set(),
    };
  }

  startLevel(index) {
    if (index + 1 > this.progress.unlocked) return;
    this.changeState(STATE.TUTORIAL, { levelIndex: index });
  }

  /** Restart button / R key: replay the current level (Level 1 from the menu). */
  restart() {
    if (this.is(STATE.MENU) || this.is(STATE.VICTORY)) this.startLevel(0);
    else this.startLevel(this.session.index);
  }

  nextLevel() {
    const next = this.session.index + 1;
    if (next < LEVELS.length) this.startLevel(next);
    else this.changeState(STATE.VICTORY);
  }

  /** Called by main.js when the tab or window loses focus. */
  autoPause() {
    if (this.is(STATE.PLAYING)) this.changeState(STATE.PAUSED);
  }

  // ---------------------------------------------------------------- actions

  /** Clicks from DOM buttons (overlay cards, mail panel, HUD, Restart). */
  handleAction(action, data = {}) {
    switch (action) {
      case 'start': this.startLevel(Number(data.level) || 0); break;
      case 'play': if (this.is(STATE.TUTORIAL)) this.changeState(STATE.PLAYING); break;
      case 'resume': if (this.is(STATE.PAUSED)) this.changeState(STATE.PLAYING); break;
      case 'restart': this.restart(); break;
      case 'title': this.changeState(STATE.MENU); break;
      case 'next': this.nextLevel(); break;
      case 'toggle': this.toggleLetter(Number(data.index)); break;
      case 'mute': this.toggleMute(); break;
      default: break;
    }
  }

  toggleMute() {
    setMuted(!isMuted());
    this.progress.muted = isMuted();
    saveProgress(this.progress);
  }

  // ------------------------------------------------------------------ rules

  updatePlaying(dt) {
    const s = this.session, I = this.input, p = s.player;

    if (I.wasPressed('pause', 'back')) { this.changeState(STATE.PAUSED); return; }

    // Timer
    s.elapsed += dt;
    const limit = s.level.timeLimit;
    if (limit) {
      const left = limit - s.elapsed;
      if (left <= 0) { this.changeState(STATE.GAME_OVER); return; }
      // Tick once per second during the final warning window.
      if (left <= TIMERS.WARNING && Math.ceil(left) !== Math.ceil(left + dt)) sfx.tick();
    }

    // Number keys pick letters at the counter; interact (E / Space) fills
    // the bag at the office or delivers on a doorstep.
    const n = I.slotPressed();
    if (n) this.toggleLetter(n - 1);
    if (I.wasPressed('interact')) this.interact();

    // Smooth pixel movement; the player reports each tile its centre enters.
    const move = {
      x: (I.isDown('right') ? 1 : 0) - (I.isDown('left') ? 1 : 0),
      y: (I.isDown('down') ? 1 : 0) - (I.isDown('up') ? 1 : 0),
    };
    for (const tile of p.update(dt, move, s.map)) {
      s.steps += tile.cost;
      if (tile.cost > 1) sfx.mud(); else sfx.step();
      this.onEnterTile(tile);
      if (!this.is(STATE.PLAYING)) return;
    }

    // Hazards
    for (const dog of s.dogs) dog.update(dt, p);
    if (p.invuln <= 0 && s.dogs.some((d) => d.hits(p))) this.bite();

    // Mail panel visibility
    if (s.map.isOfficeDoor(p.tx, p.ty) && !s.mail.allDelivered()) this.hud.showMailPanel(s.mail, s.map);
    else this.hud.hideMailPanel();
  }

  toggleLetter(index) {
    const s = this.session;
    if (!this.is(STATE.PLAYING) || !s.map.isOfficeDoor(s.player.tx, s.player.ty)) return;
    const letter = s.mail.undelivered[index];
    const result = s.mail.toggle(letter);
    if (result === 'taken') sfx.pickup();
    else if (result === 'returned') sfx.drop();
    else if (result === 'full') { sfx.wrong(); this.fx.say(`Bag full: you can carry ${s.mail.capacity} letters.`); }
    if (result === 'taken' || result === 'full') this.tutorialAfterPickup();
  }

  /** E / Space while standing still. */
  interact() {
    const s = this.session, p = s.player;
    if (s.map.isOfficeDoor(p.tx, p.ty)) this.takeAll();
    else if (s.map.buildingAtDoor(p.tx, p.ty)) this.tryDeliver({ explicit: true });
  }

  takeAll() {
    const s = this.session;
    const n = s.mail.takeAll();
    if (n) { sfx.pickup(); this.tutorialAfterPickup(); }
    else if (s.mail.isFull) { sfx.wrong(); this.fx.say('Bag is already full.'); }
  }

  tutorialAfterPickup() {
    if (this.session.level.tutorial) this.hint('pickup', 'Walk to the glowing doorsteps to deliver. Fewer steps = better grade!');
  }

  /** Called for every tile the player's centre enters. */
  onEnterTile(tile) {
    const s = this.session;
    s.trail[s.trail.length - 1].push({ x: tile.x, y: tile.y });

    const building = s.map.buildingAtDoor(tile.x, tile.y);
    if (!building) return;

    if (building.isOffice) {
      if (s.mail.allDelivered()) this.changeState(STATE.LEVEL_COMPLETE);
      return;
    }
    // Delivery is automatic on arrival; interact on a doorstep repeats the check.
    this.tryDeliver({ tile });
  }

  /** Delivers carried letters for the house whose doorstep the player is on. */
  tryDeliver({ explicit = false, tile = null } = {}) {
    const s = this.session, p = s.player;
    const at = tile ?? { x: p.tx, y: p.ty };
    const building = s.map.buildingAtDoor(at.x, at.y);
    if (!building || building.isOffice) return;

    const n = s.mail.deliverTo(building.id);
    if (n) {
      sfx.deliver();
      this.fx.burst(at.x, at.y, building.color);
      const left = s.mail.letters.length - s.mail.deliveredCount;
      this.fx.say(left
        ? `Delivered to the ${building.name}s! ${left} letter${left > 1 ? 's' : ''} to go.`
        : 'All letters delivered! Return to the Post Office.');
    } else if (s.mail.carried.length) {
      sfx.wrong();
      this.fx.say(`No.${building.id} ${building.name}: none of your letters are for this house.`);
    } else if (explicit) {
      this.fx.say(`No.${building.id} ${building.name}: your bag is empty.`);
    }
  }

  bite() {
    const s = this.session, p = s.player;
    s.bites++;
    s.steps += BITE_PENALTY_STEPS;
    const lost = s.mail.returnAll();
    this.fx.burst(p.tx, p.ty, '#ffffff');
    const office = s.map.office.door;
    p.teleport(office.x, office.y);
    p.invuln = TIMERS.BITE_INVULN;
    s.trail.push([{ x: office.x, y: office.y }]);
    this.fx.shakeScreen(0.35);
    sfx.bite();
    this.fx.say(`Woof! Bitten: +${BITE_PENALTY_STEPS} steps${lost ? `, ${lost} letter${lost > 1 ? 's' : ''} sent back to the office` : ''}.`);
  }

  /** Shows a tutorial hint only once per session. */
  hint(id, text) {
    const s = this.session;
    if (s.hintsShown.has(id)) return;
    s.hintsShown.add(id);
    this.fx.say(text, TIMERS.HINT);
  }

  // ---------------------------------------------------------------- drawing

  /**
   * Draws the level. Options:
   *   markers — target doorstep rings (PLAYING / PAUSED)
   *   routes  — optimal vs. player route overlay (LEVEL_COMPLETE)
   */
  renderWorld(ctx, { markers = false, routes = false } = {}) {
    const s = this.session;
    if (!s) return;

    ctx.save();
    this.fx.applyShake(ctx);

    ctx.drawImage(s.staticLayer, 0, 0);
    drawWaterShimmer(ctx, s.map, this.clock);

    if (markers) {
      const targets = s.mail.carriedHouseIds();
      for (const h of s.map.houses) if (targets.has(h.id)) drawDoorMarker(ctx, h.door, this.clock, h.color);
      const needOffice = s.mail.allDelivered() || (s.mail.carried.length === 0 && s.mail.hasWaiting());
      if (needOffice) drawDoorMarker(ctx, s.map.office.door, this.clock, COLORS.officeMarker);
    }

    if (routes) {
      drawRoute(ctx, [s.optimal.path], { color: COLORS.optimalRoute, width: 4, dash: [8, 6], offset: -3 });
      drawRoute(ctx, s.trail, { color: COLORS.playerRoute, width: 4, offset: 3 });
    }

    for (const dog of s.dogs) drawDog(ctx, dog);

    const p = s.player;
    const blink = p.invuln > 0 && Math.floor(this.clock * 12) % 2 === 0;
    if (!blink) p.draw(ctx, s.mail.carried.length);

    this.fx.drawWorld(ctx);
    ctx.restore();
  }

  /** F3 overlay: FPS, frame time, current state, player tile. */
  renderDebug(ctx) {
    const s = this.session;
    const lines = [
      `FPS ${this.fps}  (${this.lastFrameMs.toFixed(1)} ms)`,
      `State ${this.stateName}`,
    ];
    if (s) lines.push(`Tile ${s.player.tx},${s.player.ty}  Par ${s.optimal.cost}`);

    ctx.save();
    ctx.font = '12px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(6, 6, w, lines.length * 16 + 8);
    ctx.fillStyle = this.fps >= 55 ? '#7CFC8A' : this.fps >= 30 ? '#ffd54a' : '#ff6b5a';
    lines.forEach((l, i) => ctx.fillText(l, 14, 10 + i * 16));
    ctx.restore();
  }
}
