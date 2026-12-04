// level2.js — "Storm Season" (hard). Same tile codes as level1.js.
//
// Layout notes:
//  - The flooded river splits the village; bridges at cols 7 and 22 only.
//  - Mud (9) costs 2 steps per tile and halves walking speed.
//  - Hazards: 3 chasing dogs, a fast cart on the south road, mud patches
//    (tile 9) and two bridge barricades that alternate every 8 s.

import { TIMERS } from '../config.js';
import { gridFromStrings } from '../map.js';

export default {
  id: 2,
  name: 'Storm Season',
  tag: 'Hard',
  // capacity: omitted -> SATCHEL_CAPACITY (3)
  timeLimit: TIMERS.LEVEL2_LIMIT,
  lives: 3,
  showPar: false,
  tutorial: false,
  grid: gridFromStrings([
    '222222222222222222222222222222', // 0
    '200000000000000000000000000002', // 1
    '205550000022077770220000055502', // 2   House 1 · Post Office · House 2
    '205550000022077770220000055502', // 3
    '200600000000077770000000006002', // 4
    '211111111111111811111111111112', // 5   main road, Post Office door
    '200000015550000000055510999002', // 6   House 6 · House 7 · mud
    '209990015550222222055510999002', // 7
    '209990010600000000006010999002', // 8
    '200000010000000000000010000002', // 9
    '233333343333333333333343333332', // 10  river, bridges at cols 7 and 22
    '233333343333333333333343333332', // 11
    '222000010099999999900010000222', // 12  mud field
    '222000010099999999900010000222', // 13
    '222555010220055500220010555002', // 14  House 3 · House 4 · House 5
    '200555010220055500220010555002', // 15
    '200060010220006000220010060002', // 16
    '201111111111111111111111111102', // 17  south road (dog patrol)
    '200000000000000000000000000002', // 18
    '222222222222222222222222222222', // 19
  ]),
  houses: [
    { id: 1, name: 'Baker', color: '#c0504d', door: [3, 4] },
    { id: 2, name: 'Miller', color: '#4f81bd', door: [26, 4] },
    { id: 3, name: 'Fletcher', color: '#9b59b6', door: [4, 16] },
    { id: 4, name: 'Cooper', color: '#e67e22', door: [14, 16] },
    { id: 5, name: 'Thatcher', color: '#16a085', door: [25, 16] },
    { id: 6, name: 'Weaver', color: '#7f8c8d', door: [9, 8] },
    { id: 7, name: 'Smith', color: '#d4ac0d', door: [20, 8] },
  ],
  // Letter queue; the urgent letter jumps to the front.
  letters: [
    { house: 1 },
    { house: 2 },
    { house: 3 },
    { house: 4, priority: true },
    { house: 5 },
    { house: 7 },
  ],
  // Mud (tile 9) becomes MudPatch hazards automatically.
  hazards: [
    // Dogs patrol, chase within 4 tiles, then walk back to their route.
    { type: 'dog', path: [{ x: 8, y: 13 }, { x: 21, y: 13 }], speed: 3.2 },
    { type: 'dog', path: [{ x: 23, y: 5 }, { x: 23, y: 9 }], speed: 2.2 },
    { type: 'dog', path: [{ x: 1, y: 9 }, { x: 6, y: 9 }], speed: 2.0 },
    // A fast cart on the south road, where the houses' doors are.
    { type: 'cart', lane: [{ x: 2, y: 17 }, { x: 27, y: 17 }], speed: 6, offset: 12 },
    // Barricades on the two bridges alternate every 8 s: one is always open.
    { type: 'roadblock', tile: { x: 7, y: 10 }, startOpen: true },
    { type: 'roadblock', tile: { x: 22, y: 10 }, startOpen: false },
  ],
  intro: [
    'A storm flooded the village. Only the two <b>bridges</b> cross the river.',
    '<b>Mud</b> costs <b>2 steps</b> per tile and slows you down.',
    'Guard <b>dogs</b> chase you if you come within 4 tiles, and a fast <b>cart</b> runs the south road. A hit costs a <b>life</b> (you have <b>3</b>), <b>+10 steps</b>, and sends your letters back to the Post Office.',
    'The bridges have <b>barricades</b> that swap every 8 seconds: one bridge is always open. Watch the countdown ring.',
    'Your satchel holds <b>3 letters</b> and there are 6 to deliver, so plan your trips (number keys pick specific letters). Par is <b>hidden</b> until the end.',
    'Wrong door? <kbd>E</kbd> at a house with no letter for it costs <b>3 seconds</b>.',
    `You have <b>${TIMERS.LEVEL2_LIMIT} seconds</b>. Hold <kbd>Shift</kbd> for the planning view, but the clock keeps running.`,
  ],
};
