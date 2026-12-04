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

import { TILE, CANVAS_W, CANVAS_H, COLORS, TIMERS, MAX_DT, SCORE, FX } from './config.js';
import level1 from './levels/level1.js';
import level2 from './levels/level2.js';
import { TileMap } from './map.js';
import { DistanceTable, computeOptimalRoute, bestRouteLength } from './pathfinding.js';
import { Player } from './player.js';
import { buildHazards } from './hazards.js';
import { LetterManager } from './letters.js';
import { TripTracker } from './trips.js';
import { Tutorial, drawTutorialBox } from './tutorial.js';
import { Input } from './input.js';
import { DebugPanel } from './debugpanel.js';
import { Hud, buildHudView, drawTopBar, TOP_BAR_H } from './hud.js';
import {
  buildTargetMarkers, drawTargetEnvelope, buildPlanningView, drawPlanningView,
  buildFirstTripGuide, drawFirstTripGuide,
} from './planning.js';
import { Effects } from './effects.js';
import { evaluateRun, starRating } from './scoring.js';
import { loadProgress, saveProgress } from './storage.js';
import { sfx, setMuted, isMuted } from './audio.js';
import {
  getStaticLayer, drawWaterShimmer, drawDoorMarker, drawDeliveredCheck, drawRoute,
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
      fade: () => ({ duration: 0.5 }),
      enter() {
        g.session = g.createSession(0); // backdrop behind the title card
        g.fx.reset();
        g.hud.hideMailPanel();
        g.hud.showTitle(g.progress);
      },
      update() {
        const I = g.input;
        if (I.wasPressed('confirm', 'interact', 'slot1')) g.newRun(0);
        else if (I.wasPressed('slot2')) g.newRun(1);
      },
      render(ctx) { g.renderWorld(ctx); },
      exit() { g.hud.hide(); },
    },

    // --------------------------------------------------------- TUTORIAL
    // Briefing before each level: full how-to-play on Level 1, hazard
    // rundown on Level 2. A fresh session is built here.
    [STATE.TUTORIAL]: {
      fade: () => ({ duration: 0.45 }),          // a new level is loading
      enter({ levelIndex = 0 } = {}) {
        g.resetLevelState(levelIndex);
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
      // Soft fade when play begins after the briefing; none when unpausing.
      fade: (prev) => (prev === STATE.TUTORIAL ? { duration: 0.3, from: 0.6 } : null),
      enter() {
        if (g.session.level.tutorial) g.hint('start', `Press E to pick up letters (your satchel holds ${g.session.mail.capacity}).`);
      },
      update(dt) { g.updatePlaying(dt); },
      render(ctx) {
        g.renderWorld(ctx, { markers: true });
        // Hold SHIFT: planning view (the timer keeps running in update).
        if (g.session.planning) drawPlanningView(ctx, buildPlanningView(g.session), g.clock);
        if (g.session.tutorial) drawTutorialBox(ctx, g.session.tutorial.view(g.session));
        g.fx.drawScreen(ctx);
      },
      exit() {
        g.session.planning = false;
        g.hud.hideMailPanel();
      },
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
      render(ctx) {
        g.renderWorld(ctx, { markers: true });
        if (g.session.tutorial) drawTutorialBox(ctx, g.session.tutorial.view(g.session));
      },
      exit() { g.hud.hide(); },
    },

    // --------------------------------------------------- LEVEL_COMPLETE
    [STATE.LEVEL_COMPLETE]: {
      fade: () => ({ duration: 0.6, from: 0.7, color: '#fff6d5' }), // warm flash
      enter() {
        const s = g.session;
        const r = evaluateRun({
          steps: s.steps, par: s.optimal.cost, elapsed: s.elapsed,
          timeLimit: s.level.timeLimit, bites: s.bites,
          deliveryScore: s.deliveryPoints, tripBonus: s.trips.totalBonus,
          tripEfficiency: s.trips.averageEfficiency, tripCount: s.trips.completed.length,
          deliveries: s.mail.deliveredCount,
          // Safe Delivery: levels with lives, finished without losing one.
          safeDelivery: s.lives !== null && s.lives === s.level.lives,
        });
        g.result = r;
        g.run.results[s.index] = r;            // replaying a level overwrites its entry

        const prev = g.progress.best[s.level.id];
        const isNewBest = !prev || r.score > prev.score;
        if (isNewBest) g.progress.best[s.level.id] = { grade: r.grade, efficiency: r.efficiency, score: r.score };
        g.progress.unlocked = Math.max(g.progress.unlocked, Math.min(LEVELS.length, s.index + 2));
        const total = g.runTotal();
        const newHigh = g.recordHighScore(total); // also saves progress

        sfx.complete();
        g.logRun('complete', r);
        const hasNext = s.index + 1 < LEVELS.length;
        g.hud.showResults(s.level, r, {
          isNewBest, hasNext, nextName: hasNext ? LEVELS[s.index + 1].name : '',
          run: { total, highScore: g.progress.highScore, newHigh },
        });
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
    // Reached when a timed level's clock runs out or the last life is lost.
    [STATE.GAME_OVER]: {
      fade: () => ({ duration: 0.8, from: 0.85, color: '#3a0a06' }),   // dark red
      enter({ reason = 'time' } = {}) {
        sfx.fail();
        // Completed levels of this run + what was earned on the failed level.
        const finalScore = g.runTotal() + g.session.score;
        g.logRun(reason === 'lives' ? 'game over: no lives' : 'game over: time up', { score: finalScore });
        const newHigh = g.recordHighScore(finalScore);
        g.hud.showGameOver(g.session.level, g.session.mail, {
          reason, finalScore, highScore: g.progress.highScore, newHigh,
        });
      },
      update() {
        // R (handled globally) restarts from Level 1.
        if (g.input.wasPressed('back')) g.changeState(STATE.MENU);
      },
      render(ctx) { g.renderWorld(ctx); },
      exit() { g.hud.hide(); },
    },

    // ---------------------------------------------------------- VICTORY
    [STATE.VICTORY]: {
      fade: () => ({ duration: 0.7, from: 0.8, color: '#fff6d5' }),
      enter() {
        const results = LEVELS.map((_, i) => g.run.results[i] ?? null);
        const total = g.runTotal();
        const newHigh = g.recordHighScore(total);
        g.hud.showVictory({
          total, stars: starRating(results), results,
          highScore: g.progress.highScore, newHigh,
        });
      },
      update() {
        // R (handled globally) plays again from Level 1.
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
    // F2 tuning panel (its DOM is built the first time it opens).
    this.debugPanel = new DebugPanel(canvas.parentElement, { onRestart: () => this.restart() });
    this.hud = new Hud(LEVELS, (action, data) => this.handleAction(action, data));
    this.fx = new Effects();
    this.progress = loadProgress();
    setMuted(!!this.progress.muted);

    this.clock = 0;          // global animation clock (seconds)
    this.session = null;
    this.run = { results: {} }; // level index -> result, for the current run
    this.result = null;

    // Debug overlays: F3 = FPS/state, F4 = optimal path
    this.debug = false;
    this.debugPath = false;
    this.fps = 0;
    this.fpsFrames = 0;
    this.fpsTimer = 0;
    this.lastFrameMs = 0;

    // Pause automatically when the tab is hidden or the window loses focus.
    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.autoPause(); });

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
    const prev = this.stateName;
    this.state?.exit();
    this.stateName = name;
    this.state = this.states[name];
    this.state.enter(params);
    // Fade transition, if the new state asks for one coming from `prev`.
    const fade = this.state.fade?.(prev);
    if (fade) this.fx.fadeIn(fade.duration, fade);
  }

  is(name) { return this.stateName === name; }

  update(dt) {
    this.clock += dt;
    // Popups, particles and fades freeze while paused (they resume afterwards).
    if (!this.is(STATE.PAUSED)) this.fx.update(dt);
    const I = this.input;

    // Global actions, available in every state.
    if (I.wasPressed('mute')) this.toggleMute();
    if (I.wasPressed('debug')) this.debug = !this.debug;
    if (I.wasPressed('debugPath')) this.debugPath = !this.debugPath;
    if (I.wasPressed('debugPanel')) this.debugPanel.toggle();

    // Restart (R key or the HTML Restart button) works from any state.
    if (I.wasPressed('restart')) this.restart();
    else this.state.update(dt);

    this.hud.updateControls(isMuted());
    I.endFrame();
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.state.render(ctx);
    // HUD top bar: a pure view of the current session (see hud.js).
    if (this.session) drawTopBar(ctx, buildHudView(this.session, this.clock));
    if (this.debugPath) this.renderPathDebug(ctx);
    this.fx.drawFade(ctx);           // state transition fade, over everything
    if (this.debug) this.renderDebug(ctx);
  }

  // --------------------------------------------------------------- sessions

  createSession(index) {
    const level = LEVELS[index];
    const map = new TileMap(level.grid, level.houses);
    const office = map.office.door;
    const mail = new LetterManager(level.letters, map, level.capacity);
    // Distances between the Post Office door and every house door, computed
    // at level load with every barricade open. Par and trip scoring always use
    // this fixed table (waiting at a barricade costs time, never steps).
    const parTable = new DistanceTable(map);
    const tutorial = level.guidedTutorial ? new Tutorial() : null;
    const optimal = this.computePar({ level, map, parTable, mail, tutorial }, office);
    if (!optimal.reachable) console.warn(`Level ${level.id}: some doorstep is unreachable`);
    const session = {
      index, level, map, parTable, optimal,
      distances: parTable,        // live table: rebuilt when a RoadBlock toggles (F4, guides)
      liveRoute: null,            // F4 overlay cache: best route for the satchel
      firstTripGuide: null,       // Level 1 teaching path cache (planning.js)
      planning: false,            // SHIFT planning view active
      tutorial,                   // Level 1 step-by-step tutorial (or null)
      staticLayer: getStaticLayer(level.id, map), // built once per level
      player: new Player(office.x, office.y),
      mail,
      hazards: buildHazards(level, map), // dogs, carts, mud patches, roadblocks
      steps: 0,
      bites: 0,
      lives: level.lives ?? null, // hearts (Level 2); null = no lives system
      elapsed: 0,
      wrongDoors: 0,
      score: 0,                   // live score: deliveries + trip route bonuses
      deliveryPoints: 0,          // +100 per delivered letter
      trips: new TripTracker(parTable, office),
      deliveredHouses: new Map(), // houseId -> clock time it was completed (for the pop-in)
      trail: [[{ x: office.x, y: office.y }]],
      hintsShown: new Set(),
    };
    this.bindLetterEvents(session);
    return session;
  }

  /**
   * Par from `start`: the optimal multi-trip route for every letter. Level 1's
   * guided tutorial fixes the first two trips (one handed-out letter, then a
   * full satchel of 3), so Par is the best route that follows those steps.
   */
  computePar({ level, map, parTable, mail, tutorial }, start) {
    const doors = level.letters.map((def) => map.house(def.house).door);
    return computeOptimalRoute(parTable, start, doors, mail.capacity, {
      firstTrip: tutorial ? [mail.letters[0].id] : [],
      secondTripSize: tutorial ? mail.capacity : 0,
    });
  }

  /** Feedback and rules driven by LetterManager events. */
  bindLetterEvents(s) {
    s.mail.onPickup((letters) => {
      s.trips.start(s.steps, { x: s.player.tx, y: s.player.ty }); // first pickup opens a trip
      s.tutorial?.onPickup();
      sfx.pickup();
      const urgent = letters.filter((l) => l.priority).length;
      this.fx.say(`Picked up ${letters.length} letter${letters.length > 1 ? 's' : ''}${urgent ? ` (${urgent} urgent!)` : ''}.`);
      if (s.level.tutorial) this.hint('pickup', 'Follow the coloured rings and press E at each matching door.');
    });

    s.mail.onDeliver((letter, house) => {
      s.score += SCORE.DELIVERY;
      s.deliveryPoints += SCORE.DELIVERY;
      s.trips.recordDelivery(house.door);
      s.tutorial?.onDeliver();
      sfx.deliver();
      this.fx.burst(house.door.x, house.door.y, letter.color);
      this.fx.floatText(house.door.x, house.door.y, `+${SCORE.DELIVERY}`, letter.color);
      // A house is "delivered" once none of its letters are left anywhere.
      if (s.mail.isHouseComplete(house.id)) s.deliveredHouses.set(house.id, this.clock);
      const left = s.mail.letters.length - s.mail.deliveredCount;
      if (left) this.fx.say(`Delivered to the ${house.name}s! ${left} letter${left > 1 ? 's' : ''} to go.`);
    });

    s.mail.onWrongDoor((house) => {
      s.wrongDoors++;
      s.elapsed += TIMERS.WRONG_DOOR_PENALTY;
      this.fx.floatText(house.door.x, house.door.y, `−${TIMERS.WRONG_DOOR_PENALTY}s Wrong House`, COLORS.penalty);
      sfx.wrong();
      this.fx.shakeScreen(FX.WRONG_DOOR_SHAKE);
      this.fx.say(`Wrong door! No letter for No.${house.id} ${house.name}: −${TIMERS.WRONG_DOOR_PENALTY}s`);
    });
  }

  startLevel(index) {
    if (index + 1 > this.progress.unlocked) return;
    this.changeState(STATE.TUTORIAL, { levelIndex: index });
  }

  /** Starts a fresh run (scores of earlier levels forgotten) at `index`. */
  newRun(index = 0) {
    this.run = { results: {} };
    this.startLevel(index);
  }

  /**
   * Restart button / R key.
   *  - during a level (or its briefing, pause or results): replay that level
   *  - on the menu, after GAME_OVER or after VICTORY: a new run from Level 1
   */
  restart() {
    if (this.is(STATE.MENU) || this.is(STATE.VICTORY) || this.is(STATE.GAME_OVER)) {
      this.newRun(0);
      return;
    }
    delete this.run.results[this.session.index]; // the replay replaces its score
    this.startLevel(this.session.index);
  }

  /**
   * Everything a level attempt owns is rebuilt here: map, player, letters
   * (and their event listeners), dogs, trips, tutorial, timer and score live
   * in the new session; effects, held keys and the mail panel are cleared.
   * Nothing from the previous attempt survives.
   */
  resetLevelState(levelIndex) {
    this.session = this.createSession(levelIndex);
    this.result = null;
    this.fx.reset();
    this.input.clear();
    this.hud.hideMailPanel();
  }

  /**
   * Console run log at the end of a level (complete or game over): time left,
   * efficiency, hits and the per-trip breakdown, for balancing.
   */
  logRun(outcome, result = {}) {
    const s = this.session;
    const limit = s.level.timeLimit;
    const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
    const summary = {
      level: `${s.level.id} ${s.level.name}`,
      outcome,
      timeLeft: limit ? `${Math.max(0, limit - s.elapsed).toFixed(1)} s of ${limit}` : '—',
      steps: s.steps,
      par: s.optimal.cost,
      efficiency: pct(s.steps ? Math.min(1, s.optimal.cost / s.steps) : null),
      avgTripEfficiency: pct(s.trips.averageEfficiency),
      hits: s.bites,
      livesLeft: s.lives ?? '—',
      delivered: `${s.mail.deliveredCount}/${s.mail.letters.length}`,
      wrongDoors: s.wrongDoors,
      score: result.score ?? s.score,
    };
    console.groupCollapsed?.(`%c[Village Messenger] Level ${s.level.id}: ${outcome} · ${summary.timeLeft} left · efficiency ${summary.efficiency} · ${s.bites} hit(s)`,
      'color:#b8322a;font-weight:bold');
    console.table?.([summary]);
    if (s.trips.completed.length) {
      console.table?.(s.trips.completed.map((t) => ({
        trip: t.number, ended: t.reason, steps: t.actual, best: t.optimal, efficiency: pct(t.efficiency), bonus: t.bonus,
      })));
    }
    console.groupEnd?.();
    return summary;
  }

  /** Sum of the level scores completed in the current run. */
  runTotal() {
    return Object.values(this.run.results).reduce((sum, r) => sum + r.score, 0);
  }

  /** Keeps the best score ever in localStorage. Returns true if it is new. */
  recordHighScore(score) {
    const isNew = score > (this.progress.highScore ?? 0);
    if (isNew) this.progress.highScore = score;
    saveProgress(this.progress);
    return isNew;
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
      case 'start': this.newRun(Number(data.level) || 0); break;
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

    // Planning view is shown while SHIFT is held; nothing is paused.
    s.planning = I.isDown('plan');

    // Tutorial steps 1–3 freeze the clock.
    s.tutorial?.update(dt);

    // Timer
    if (!s.tutorial?.pausesTimer) s.elapsed += dt;
    const limit = s.level.timeLimit;
    if (limit) {
      const left = limit - s.elapsed;
      if (left <= 0) { this.changeState(STATE.GAME_OVER); return; }
      // Tick once per second during the final warning window.
      if (left <= TIMERS.WARNING && Math.ceil(left) !== Math.ceil(left + dt)) sfx.warning();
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
      // Tutorial step 1 is a warm-up: those tiles don't count. When it ends,
      // Par and the route trail restart from where the player stands.
      if (!s.tutorial?.inWarmup) s.steps += tile.cost;
      if (s.tutorial?.onTileEntered()) {
        s.optimal = this.computePar(s, tile);
        s.trail = [[{ x: tile.x, y: tile.y }]];
      }
      if (tile.cost > 1) sfx.mud(); else sfx.step();
      this.onEnterTile(tile);
      if (!this.is(STATE.PLAYING)) return;
    }

    // Hazards
    // Hazards: every one moves/ticks, then damaging ones are AABB-tested.
    const env = { player: p, map: s.map, hazards: s.hazards, onMapChanged: (h, info) => this.onMapChanged(h, info) };
    for (const h of s.hazards) {
      h.update(dt, env);
      if (h.alerted) { sfx.bark(); h.alerted = false; } // a dog just started chasing
    }
    if (p.invuln <= 0) {
      const hit = s.hazards.find((h) => h.damaging && h.hits(p));
      if (hit) this.hurt(hit);
    }

    // Mail panel visibility
    if (s.map.isOfficeDoor(p.tx, p.ty) && !s.mail.allDelivered()) this.hud.showMailPanel(s.mail, s.map);
    else this.hud.hideMailPanel();
  }

  toggleLetter(index) {
    const s = this.session;
    if (!this.is(STATE.PLAYING) || !s.map.isOfficeDoor(s.player.tx, s.player.ty)) return;
    if (s.tutorial && !s.tutorial.allowsLetterChoice) {
      this.fx.say('Use E for now: choosing letters with number keys unlocks in step 4.');
      return;
    }
    const result = s.mail.toggle(s.mail.undelivered[index]); // 'taken' emits pickup
    if (result === 'returned') {
      sfx.drop();
      // Put everything back before delivering anything: no trip happened.
      if (!s.mail.carried.length && !s.trips.active?.doors.length) s.trips.cancel();
    } else if (result === 'full') this.satchelFull();
  }

  /** E / Space: pick up at the Post Office door, deliver at a house door. */
  interact() {
    const s = this.session, p = s.player;
    const building = s.map.buildingAtDoor(p.tx, p.ty);
    if (!building) return;
    if (building.isOffice) {
      const limit = s.tutorial?.pickupLimit;
      const { reason } = s.mail.pickUp(limit ?? undefined);
      if (reason === 'full' && limit) this.fx.say('One letter for now: deliver it first.');
      else if (reason === 'full') this.satchelFull();
      else if (reason === 'empty' && !s.mail.allDelivered()) this.fx.say('No letters waiting. Deliver the ones you carry.');
    } else {
      const delivered = s.mail.deliverAt(building); // emits deliver or wrongDoor
      // Satchel empty: the final trip ends here; otherwise the walk back to the
      // office for the next batch is part of this trip (it ends on 'returned').
      if (delivered.length && !s.mail.carried.length && !s.mail.hasWaiting()) this.finishTrip('empty');
      // The level ends the moment the last letter in the queue is delivered.
      if (s.mail.allDelivered()) this.changeState(STATE.LEVEL_COMPLETE);
    }
  }

  satchelFull() {
    sfx.wrong();
    this.fx.say(`Satchel full: it holds ${this.session.mail.capacity} letters.`);
  }

  /** Called for every tile the player's centre enters. */
  onEnterTile(tile) {
    const s = this.session;
    s.trail[s.trail.length - 1].push({ x: tile.x, y: tile.y });

    const building = s.map.buildingAtDoor(tile.x, tile.y);
    if (!building) return;

    if (building.isOffice) {
      if (s.trips.active) this.finishTrip('returned');
      return;
    }
    // Delivery needs E; nudge the player when they reach a matching door.
    if (s.mail.carriedHouseIds().has(building.id)) this.hint(`door-${building.id}`, `Press E to deliver to No.${building.id} ${building.name}.`);
  }

  /** A RoadBlock opened or closed: rebuild the live distance table. */
  onMapChanged(hazard, { pushedPlayer = false } = {}) {
    const s = this.session;
    if (pushedPlayer) this.fx.say('The barricade closed: you were pushed off the bridge.');
    s.distances = new DistanceTable(s.map);
    s.liveRoute = null;
    s.firstTripGuide = null;
  }

  /**
   * A damaging hazard (dog, cart) touched the player:
   *   1. lose 1 life (0 lives -> GAME_OVER)
   *   2. one random carried letter drops and returns to the Post Office queue
   *   3. the current trip ends and is scored on what it delivered; if letters
   *      are still carried, a new trip starts from here
   *   4. invulnerable (blinking) for TIMERS.HIT_INVULN seconds
   *   5. knocked back 1 tile away from the hazard
   */
  hurt(hazard) {
    const s = this.session, p = s.player;
    s.bites++;
    if (s.lives !== null) {
      s.lives--;
      if (s.lives <= 0) {
        sfx.hit();
        this.changeState(STATE.GAME_OVER, { reason: 'lives', by: hazard.kind });
        return;
      }
    }

    const dropped = s.mail.dropRandom();
    if (s.trips.active) this.finishTrip('hit');
    if (s.mail.carried.length) s.trips.start(s.steps, { x: p.tx, y: p.ty });
    s.liveRoute = null;

    p.invuln = TIMERS.HIT_INVULN;
    const dir = hazard.knockbackDir(p);
    p.knockBack(dir.x, dir.y);

    this.fx.burst(p.tx, p.ty, '#ffffff');
    this.fx.shakeScreen(FX.HIT_SHAKE);
    this.fx.floatText(p.tx, p.ty, '−1 life', COLORS.penalty);
    sfx.hit();
    const what = hazard.kind === 'cart' ? 'Hit by a cart!' : 'Woof! Bitten!';
    const lostText = dropped
      ? ` You dropped the letter for No.${dropped.targetHouseId}: it went back to the Post Office.`
      : '';
    this.fx.say(`${what} −1 life.${lostText}`, TIMERS.TOAST + 1);
  }

  /** Scores the open trip, adds its route bonus and shows the popup. */
  finishTrip(reason) {
    const s = this.session;
    const trip = s.trips.end(s.steps, reason);
    if (!trip) return;
    s.score += trip.bonus;
    s.tutorial?.onTripEnd(trip);
    if (trip.bonus) this.fx.floatText(s.player.tx, s.player.ty, `+${trip.bonus}`, COLORS.perfect);

    const pct = Math.round(trip.efficiency * 100);
    const avg = Math.round(s.trips.averageEfficiency * 100);
    const color = trip.bonus >= 150 ? COLORS.perfect : trip.bonus > 0 ? COLORS.good : COLORS.meh;
    const title = trip.bonus ? `${trip.label} +${trip.bonus}` : `ROUTE ${pct}%`;
    this.fx.popup(title, `Trip ${trip.number}: ${trip.actual} steps (best ${trip.optimal}) · ${pct}% · avg ${avg}%`, color);
    if (trip.bonus >= 150) sfx.perfect();
    else if (trip.bonus > 0) sfx.good();
  }

  /** Shows a tutorial hint only once per session. */
  hint(id, text) {
    const s = this.session;
    if (s.tutorial) return; // the tutorial boxes give the guidance instead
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
    for (const h of s.hazards) if (h.layer === 'ground') h.draw(ctx, this.clock); // mud, barricades

    if (markers) {
      // Level 1: faint optimal path for the first trip (teaching aid).
      const guide = buildFirstTripGuide(s);
      if (guide) drawFirstTripGuide(ctx, guide);

      // Each door you carry a letter for: a ring on the doorstep and a
      // bobbing envelope above it, in that letter's colour.
      for (const marker of buildTargetMarkers(s)) {
        drawDoorMarker(ctx, marker.door, this.clock, marker.color, { arrow: false });
        drawTargetEnvelope(ctx, marker, this.clock);
      }
      if (s.mail.carried.length === 0 && s.mail.hasWaiting()) {
        drawDoorMarker(ctx, s.map.office.door, this.clock, COLORS.officeMarker);
      }
    }

    // Checkmark above every house whose letters are all delivered.
    for (const [houseId, since] of s.deliveredHouses) {
      drawDeliveredCheck(ctx, s.map.house(houseId), this.clock - since);
    }

    if (routes) {
      drawRoute(ctx, [s.optimal.path], { color: COLORS.optimalRoute, width: 4, dash: [8, 6], offset: -3 });
      drawRoute(ctx, s.trail, { color: COLORS.playerRoute, width: 4, offset: 3 });
    }

    for (const h of s.hazards) if (h.layer === 'actor') h.draw(ctx, this.clock);

    const p = s.player;
    const blink = p.invuln > 0 && Math.floor(this.clock * 12) % 2 === 0;
    if (!blink) p.draw(ctx, s.mail.carried.length);

    this.fx.drawWorld(ctx);
    ctx.restore();
  }

  /**
   * Best route for the letters currently carried, from the player's tile:
   * brute-force order over their doors (≤ 4 targets) via the distance table.
   * With an empty satchel it is simply the way back to the Post Office.
   * Cached until the player's tile or the satchel changes.
   */
  liveRoute() {
    const s = this.session, p = s.player;
    const doors = [...s.mail.carriedHouseIds()].map((id) => s.map.house(id).door);
    const key = `${p.tx},${p.ty}|${doors.map((d) => `${d.x},${d.y}`).join(';')}`;
    if (s.liveRoute?.key === key) return s.liveRoute;

    const start = { x: p.tx, y: p.ty };
    let targets = doors;
    if (!doors.length) targets = s.mail.allDelivered() ? [] : [s.map.office.door];
    const { length, order } = bestRouteLength(start, targets, s.distances);
    s.liveRoute = { key, length, order, path: s.distances.pathThrough(start, order) };
    return s.liveRoute;
  }

  /** F4 overlay: Par route (dashed gold) + live best route for the satchel (cyan, numbered). */
  renderPathDebug(ctx) {
    const s = this.session;
    if (!s) return;
    drawRoute(ctx, [s.optimal.path], { color: COLORS.optimalRoute, width: 3, dash: [6, 6], offset: -3 });

    const playing = this.is(STATE.PLAYING) || this.is(STATE.PAUSED);
    const live = playing ? this.liveRoute() : null;
    if (live) {
      drawRoute(ctx, [live.path], { color: COLORS.liveRoute, width: 3, offset: 3 });
      ctx.save();
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      live.order.forEach((t, i) => {
        const x = t.x * TILE + TILE / 2 + 3, y = t.y * TILE + TILE / 2 + 3;
        ctx.fillStyle = COLORS.liveRoute;
        ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#06222b';
        ctx.fillText(String(i + 1), x, y + 0.5);
      });
      ctx.restore();
    }

    // Legend, bottom-left
    const lines = [`F4 · Par ${s.optimal.cost} steps (gold, dashed)`];
    if (live) lines.push(`Best from here: ${live.length} steps (cyan)`);
    ctx.save();
    ctx.font = '12px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
    const h = lines.length * 16 + 8;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(6, CANVAS_H - h - 6, w, h);
    ctx.fillStyle = '#ffffff';
    lines.forEach((l, i) => ctx.fillText(l, 14, CANVAS_H - h - 2 + i * 16));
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
    ctx.fillRect(6, TOP_BAR_H + 6, w, lines.length * 16 + 8);
    ctx.fillStyle = this.fps >= 55 ? '#7CFC8A' : this.fps >= 30 ? '#ffd54a' : '#ff6b5a';
    lines.forEach((l, i) => ctx.fillText(l, 14, TOP_BAR_H + 10 + i * 16));
    ctx.restore();
  }
}
