// tools/balance.js — derives the level time limits from the real maps.
//
//   node tools/balance.js        (run from the village-messenger folder)
//
// It loads the actual level data, map, Par solver and tuning config, then
// estimates how long different players need:
//
//   walking time  = Σ seconds per tile along a route
//                   (1 / (PLAYER.SPEED × speed modifier of the tile walked on))
//   stop time     = pickups + deliveries × seconds per stop
//   Level 2 extra = walking × (HAZARD_TIME_FACTOR − 1) for dodging, plus
//                   BARRICADE_WAIT per centre-bridge crossing
//   a route at efficiency e takes Par / e steps at Par's average pace.
//
// Targets (config.js → BALANCE):
//   Level 1: a new player (NEW_PLAYER_EFFICIENCY, slow stops) finishes with
//            L1_TARGET_SECONDS_LEFT seconds left.
//   Level 2: the time limit is exactly what a player at
//            L2_REQUIRED_EFFICIENCY needs, so worse routing runs out of time.

import level1 from '../js/levels/level1.js';
import level2 from '../js/levels/level2.js';
import { TileMap } from '../js/map.js';
import { DistanceTable, computeOptimalRoute } from '../js/pathfinding.js';
import { LetterManager } from '../js/letters.js';
import { PLAYER, BALANCE, LEVEL_TUNING } from '../js/config.js';

const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

/** Seconds to walk a tile path (pace uses the tile you are standing on). */
function walkSeconds(map, path) {
  let t = 0;
  for (let i = 1; i < path.length; i++) t += 1 / (PLAYER.SPEED * map.getSpeedModifier(path[i - 1].x, path[i - 1].y));
  return t;
}

function setup(level) {
  const map = new TileMap(level.grid, level.houses);
  const table = new DistanceTable(map);
  const mail = new LetterManager(level.letters, map, level.capacity);
  const doors = level.letters.map((d) => map.house(d.house).door);
  return { map, table, mail, doors, office: map.office.door };
}

/** A "follow the queue" player: E takes the next letters, delivered in queue order. */
function queueOrderRoute({ table, mail, map, office }, firstTripSize = null) {
  const queue = mail.letters.map((l) => map.house(l.targetHouseId).door);
  const trips = [];
  let i = 0;
  if (firstTripSize) { trips.push(queue.slice(0, firstTripSize)); i = firstTripSize; }
  for (; i < queue.length; i += mail.capacity) trips.push(queue.slice(i, i + mail.capacity));
  let path = [office];
  trips.forEach((stops, k) => {
    const last = k === trips.length - 1;
    path = path.concat(table.pathThrough(office, last ? stops : [...stops, office]).slice(1));
  });
  const steps = path.slice(1).reduce((sum, p) => sum + map.stepCost(p.x, p.y), 0);
  return { path, steps, trips: trips.length, stops: trips.length + queue.length };
}

// ------------------------------------------------------------------ Level 1

function balanceLevel1() {
  const L = setup(level1);
  // Par exactly as the game computes it (tutorial: 1 letter, then a full satchel).
  const par = computeOptimalRoute(L.table, L.office, L.doors, L.mail.capacity, {
    firstTrip: [L.mail.letters[0].id], secondTripSize: L.mail.capacity,
  });
  // The timer only runs from tutorial step 4: drop the first (paused) trip,
  // office -> first house, from the timed part.
  const firstHouse = L.map.house(L.mail.letters[0].targetHouseId).door;
  const pausedSteps = L.table.dist(L.office, firstHouse);
  const timedParSteps = par.cost - pausedSteps;
  const pace = walkSeconds(L.map, par.path) / par.cost;                       // s per step

  const letters = L.mail.letters.length;
  const timedStops = (par.trips.length - 1) + (letters - 1) + 1;              // pickups + deliveries after step 3
  const newPlayerSteps = timedParSteps / BALANCE.NEW_PLAYER_EFFICIENCY;
  const newPlayerSeconds = newPlayerSteps * pace + timedStops * BALANCE.NEW_PLAYER_STOP_SECONDS;
  const naive = queueOrderRoute(L, 1);

  const recommended = Math.ceil((newPlayerSeconds + BALANCE.L1_TARGET_SECONDS_LEFT) / 5) * 5;
  return {
    par: par.cost,
    timedParSteps,
    paceSecondsPerStep: round(pace, 3),
    queueOrderEfficiency: round(par.cost / naive.steps, 2),
    newPlayer: { efficiency: BALANCE.NEW_PLAYER_EFFICIENCY, steps: Math.round(newPlayerSteps), seconds: round(newPlayerSeconds) },
    expertSeconds: round(timedParSteps * pace + timedStops * BALANCE.STOP_SECONDS),
    recommendedTimeLimit: recommended,
    configured: LEVEL_TUNING[1].TIME_LIMIT,
    newPlayerSecondsLeft: round(LEVEL_TUNING[1].TIME_LIMIT - newPlayerSeconds),
  };
}

// ------------------------------------------------------------------ Level 2

function balanceLevel2() {
  const L = setup(level2);
  const par = computeOptimalRoute(L.table, L.office, L.doors, L.mail.capacity);
  const pace = walkSeconds(L.map, par.path) / par.cost;
  const stops = par.trips.length + L.mail.letters.length;
  const bridgeCrossings = par.path.filter((p) => p.x === 15 && p.y === 11).length;

  /** Estimated seconds for a player whose route has efficiency e (Par / steps). */
  const secondsAt = (e) => (par.cost / e) * pace * BALANCE.HAZARD_TIME_FACTOR
    + stops * BALANCE.STOP_SECONDS
    + bridgeCrossings * BALANCE.BARRICADE_WAIT;

  const naive = queueOrderRoute(L);
  const naiveEff = par.cost / naive.steps;
  const recommended = Math.floor(secondsAt(BALANCE.L2_REQUIRED_EFFICIENCY));   // whole seconds: the gate is tight
  const limit = LEVEL_TUNING[2].TIME_LIMIT;
  // Lowest efficiency that still finishes inside the configured limit.
  let minEff = 1;
  for (let e = 1; e >= 0.3; e -= 0.005) { if (secondsAt(e) <= limit) minEff = e; else break; }

  return {
    par: par.cost,
    paceSecondsPerStep: round(pace, 3),
    centreBridgeCrossingsOnPar: bridgeCrossings,
    secondsNeeded: Object.fromEntries([1, 0.9, 0.8, 0.75, 0.7, 0.6].map((e) => [`${Math.round(e * 100)}%`, round(secondsAt(e))])),
    queueOrderPlayer: { efficiency: round(naiveEff, 2), seconds: round(secondsAt(naiveEff)) },
    recommendedTimeLimit: recommended,
    configured: limit,
    minimumEfficiencyToFinish: round(minEff, 3),
  };
}

const l1 = balanceLevel1();
const l2 = balanceLevel2();
console.log('Level 1 (tutorial)');
console.table(l1);
console.log('Level 2 (hard)');
console.table({ ...l2, secondsNeeded: undefined });
console.table(l2.secondsNeeded);

const ok1 = Math.abs(l1.newPlayerSecondsLeft - BALANCE.L1_TARGET_SECONDS_LEFT) <= 5;
const ok2 = Math.abs(l2.minimumEfficiencyToFinish - BALANCE.L2_REQUIRED_EFFICIENCY) <= 0.03;
console.log(`Level 1 target (new player ~${BALANCE.L1_TARGET_SECONDS_LEFT}s left): ${ok1 ? 'OK' : `adjust TIME_LIMIT to ${l1.recommendedTimeLimit}`}`);
console.log(`Level 2 target (needs >= ${BALANCE.L2_REQUIRED_EFFICIENCY * 100}% efficiency): ${ok2 ? 'OK' : `adjust TIME_LIMIT to ${l2.recommendedTimeLimit}`}`);
process.exitCode = ok1 && ok2 ? 0 : 1;
