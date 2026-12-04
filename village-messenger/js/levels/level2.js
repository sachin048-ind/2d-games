// level2.js — "Storm Season" (hard). Same data format as level1.js.

import { TIMERS } from '../config.js';

export default {
  id: 2,
  name: 'Storm Season',
  tag: 'Hard',
  capacity: 2,
  timeLimit: TIMERS.LEVEL2_LIMIT,
  showPar: false,
  tutorial: false,
  postOffice: { x: 13, y: 2, w: 4, h: 3 },
  houses: [
    { id: 1, name: 'Baker', x: 2, y: 2, w: 3, h: 2, color: '#c0504d' },
    { id: 2, name: 'Miller', x: 25, y: 2, w: 3, h: 2, color: '#4f81bd' },
    { id: 3, name: 'Fletcher', x: 3, y: 14, w: 3, h: 2, color: '#9b59b6' },
    { id: 4, name: 'Cooper', x: 13, y: 14, w: 3, h: 2, color: '#e67e22' },
    { id: 5, name: 'Thatcher', x: 24, y: 14, w: 3, h: 2, color: '#16a085' },
    { id: 6, name: 'Weaver', x: 8, y: 6, w: 3, h: 2, color: '#7f8c8d' },
    { id: 7, name: 'Smith', x: 19, y: 6, w: 3, h: 2, color: '#d4ac0d' },
  ],
  letters: [1, 2, 3, 4, 5, 7],
  terrain: [
    ['=', 1, 5, 28, 1],
    ['=', 3, 4, 1, 1], ['=', 26, 4, 1, 1],
    ['=', 7, 6, 1, 4], ['=', 22, 6, 1, 4],
    ['=', 7, 12, 1, 5], ['=', 22, 12, 1, 5],
    ['=', 2, 17, 26, 1],
    ['~', 1, 10, 28, 2],
    ['b', 7, 10, 1, 2], ['b', 22, 10, 1, 2],
    [',', 10, 12, 9, 2], [',', 24, 6, 3, 3], [',', 2, 7, 3, 2],
    ['T', 12, 7, 6, 1], ['T', 9, 14, 2, 3], ['T', 18, 14, 2, 3],
    ['T', 1, 12, 2, 3], ['T', 27, 12, 2, 2], ['T', 10, 2, 2, 2], ['T', 18, 2, 2, 2],
    ['*', 5, 3, 1, 1], ['*', 23, 3, 1, 1], ['*', 16, 16, 1, 1], ['*', 6, 15, 1, 1],
  ],
  dogs: [
    { path: [{ x: 8, y: 13 }, { x: 21, y: 13 }], speed: 3.2 },
    { path: [{ x: 23, y: 5 }, { x: 23, y: 9 }], speed: 2.2 },
    { path: [{ x: 2, y: 17 }, { x: 27, y: 17 }], speed: 4.0, offset: 12 },
    { path: [{ x: 1, y: 9 }, { x: 7, y: 9 }], speed: 2.0 },
  ],
  intro: [
    'A storm flooded the village. Only the two <b>bridges</b> cross the river.',
    '<b>Mud</b> costs <b>2 steps</b> per tile and slows you down.',
    'Guard <b>dogs</b> patrol the roads. A bite costs <b>+10 steps</b> and every letter in your bag goes back to the Post Office.',
    'Your bag holds only <b>2 letters</b>, so plan your trips. Par is <b>hidden</b> until the end.',
    `You have <b>${TIMERS.LEVEL2_LIMIT} seconds</b>, and the clock runs while you plan.`,
  ],
};
