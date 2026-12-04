// level2.js — "Storm Season" (hard). Same tile codes as level1.js.
//
// Design goal: the shortest route is usually the most dangerous one.
//  - Hedges line both main roads, so fast east–west travel means riding the
//    cart lanes (rows 8 and 17); the only cart-free ways around are long.
//  - Two bridges: the centre bridge (col 15) is the short way south but has a
//    toggling RoadBlock and a dog patrolling its south exit; the west bridge
//    (col 5) is safe but adds a detour.
//  - Mud fields sit on the straight lines between areas and look like
//    shortcuts, but mud costs 2 steps per tile (weighted Dijkstra) and halves
//    your speed. They are safe from carts, not efficient.
//  - Par (shortest steps) uses the risky lines; the safest full route costs
//    about 17% more steps. Every leg is a risk-vs-efficiency decision.

import { LEVEL_TUNING } from '../config.js';

const T = LEVEL_TUNING[2];
import { gridFromStrings } from '../map.js';

export default {
  id: 2,
  name: 'Storm Season',
  tag: 'Hard',
  // capacity: omitted -> SATCHEL_CAPACITY (3)
  // Read from config each time the level starts (F2 panel tunable).
  get timeLimit() { return T.TIME_LIMIT; },
  get lives() { return T.LIVES; },
  showPar: false,
  tutorial: false,
  grid: gridFromStrings([
    '222222222222222222222222222222', // 0
    '200000000002000000200000000002', // 1
    '205550220002000000200220555002', // 2   House 1 (NW)                       House 2 (NE)
    '205550220002000000200220555002', // 3
    '200600220000077770000000060222', // 4   doors · Post Office (centre)
    '200100005550077770055500010222', // 5   House 3 · House 4
    '200100005550077770055500010222', // 6
    '222122222622222822226222212222', // 7   hedge: only doors and connectors open
    '211111111111111111111111111112', // 8   NORTH MAIN ROAD (cart)
    '200001002222220109999999999002', // 9   west approach · hedge · centre approach · mud "shortcut" (dog)
    '200001002222220109999999999002', // 10
    '233334333333333433333333333332', // 11  river · west bridge (5) · centre bridge (15, barricade)
    '233334333333333433333333333332', // 12
    '222201099999990100009990002222', // 13  mud fields · centre exit (dog patrol)
    '205551099999990155509990555002', // 14  House 5 · House 6 · House 7
    '205551099999990155509990555002', // 15
    '222621222222222126222222262222', // 16  hedge: only doors and connectors open
    '211111111111111111111111111112', // 17  SOUTH MAIN ROAD (cart)
    '222222222222222222222222222222', // 18
    '222222222222222222222222222222', // 19
  ]),
  houses: [
    { id: 1, name: 'Baker', color: '#c0504d', door: [3, 4] },
    { id: 2, name: 'Miller', color: '#4f81bd', door: [25, 4] },
    { id: 3, name: 'Fletcher', color: '#9b59b6', door: [9, 7] },
    { id: 4, name: 'Cooper', color: '#e67e22', door: [20, 7] },
    { id: 5, name: 'Thatcher', color: '#16a085', door: [3, 16] },
    { id: 6, name: 'Weaver', color: '#7f8c8d', door: [17, 16] },
    { id: 7, name: 'Smith', color: '#d4ac0d', door: [25, 16] },
  ],
  // 10 letters; the urgent one jumps to the front of the queue.
  letters: [
    { house: 1 },
    { house: 2 },
    { house: 3 },
    { house: 4 },
    { house: 5 },
    { house: 6, priority: true },
    { house: 7 },
    { house: 6 },
    { house: 3 },
    { house: 2 },
  ],
  // Mud (tile 9) becomes MudPatch hazards automatically.
  hazards: [
    // Dogs: one guards the centre bridge's south exit, one prowls the north
    // mud field. Both chase within 4 tiles.
    { type: 'dog', path: [{ x: 14, y: 13 }, { x: 22, y: 13 }], speed: T.DOG_BRIDGE_SPEED },
    { type: 'dog', path: [{ x: 16, y: 9 }, { x: 27, y: 9 }], speed: T.DOG_MUD_SPEED },
    // Carts on both main roads.
    { type: 'cart', lane: [{ x: 2, y: 8 }, { x: 27, y: 8 }], speed: T.CART_NORTH_SPEED },
    { type: 'cart', lane: [{ x: 2, y: 17 }, { x: 27, y: 17 }], speed: T.CART_SOUTH_SPEED, offset: 10 },
    // The centre bridge opens and closes every 8 s; the west bridge never closes.
    { type: 'roadblock', tile: { x: 15, y: 11 }, startOpen: true },
  ],
  get intro() { return [
    `A storm hit the village: <b>10 letters</b>, <b>7 houses</b>, <b>${T.TIME_LIMIT} seconds</b> and <b>${T.LIVES} lives</b>. Your satchel holds 3.`,
    'Hedges line the <b>main roads</b>, and <b>carts</b> race along them. The fast way east or west is the dangerous way.',
    'The <b>centre bridge</b> is the short way south, but a barricade closes it every 8 s and a <b>dog</b> guards its exit. The <b>west bridge</b> is safe but longer.',
    '<b>Mud fields</b> look like shortcuts, but each mud tile costs <b>2 steps</b> and slows you down.',
    'A hit from a dog or cart costs a <b>life</b>, knocks you back, and makes you <b>drop a random letter</b> (it returns to the Post Office). Lose no lives for a <b>+200 Safe Delivery</b> bonus. Par is <b>hidden</b> until the end.',
    `Hold <kbd>Shift</kbd> to plan, but the clock keeps running.`,
  ]; },
};
