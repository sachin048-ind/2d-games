// level1.js — "Morning Round" (tutorial). Pure data, see the format notes below.
//
// terrain:    [char, x, y, w, h] rectangles painted in order over a grass
//             field with a tree border (later entries overwrite earlier).
// postOffice / houses: building footprints (solid). The doorstep is the tile
//             directly below the bottom-centre of the footprint.
// letters:    one entry per letter = the house id it must be delivered to.
// dogs:       patrol rails (tile waypoints, walked back and forth).

import { TIMERS } from '../config.js';

export default {
  id: 1,
  name: 'Morning Round',
  tag: 'Tutorial',
  capacity: 3,
  timeLimit: TIMERS.LEVEL1_LIMIT,
  showPar: true,
  tutorial: true,
  postOffice: { x: 13, y: 2, w: 4, h: 3 },
  houses: [
    { id: 1, name: 'Baker', x: 3, y: 3, w: 3, h: 2, color: '#c0504d' },
    { id: 2, name: 'Miller', x: 23, y: 3, w: 3, h: 2, color: '#4f81bd' },
    { id: 3, name: 'Fletcher', x: 4, y: 13, w: 3, h: 2, color: '#9b59b6' },
    { id: 4, name: 'Cooper', x: 22, y: 13, w: 3, h: 2, color: '#e67e22' },
  ],
  letters: [1, 2, 3],
  terrain: [
    ['=', 2, 6, 26, 1],
    ['=', 4, 5, 1, 1], ['=', 24, 5, 1, 1], ['=', 15, 5, 1, 1],
    ['=', 5, 7, 1, 9],
    ['=', 23, 7, 1, 9],
    ['~', 11, 9, 8, 4],
    ['T', 8, 2, 2, 2], ['T', 19, 2, 2, 2], ['T', 1, 10, 3, 2], ['T', 26, 10, 2, 2],
    ['T', 9, 15, 3, 2], ['T', 17, 15, 4, 2], ['T', 12, 17, 6, 1],
    ['*', 7, 8, 2, 1], ['*', 20, 8, 2, 1], ['*', 14, 15, 2, 1],
  ],
  dogs: [],
  intro: [
    'Welcome, new messenger! You start on the <b>Post Office</b> doorstep.',
    'Press <kbd>1</kbd>–<kbd>3</kbd> to pick letters (or <kbd>Space</kbd> to take all).',
    'Step onto the <b>doorstep</b> of the matching house to deliver. Glowing rings mark your targets.',
    'When your bag is empty and every letter is delivered, <b>return to the Post Office</b>.',
    'Score = <b>Par ÷ your steps</b>. Par is the shortest possible route — plan before you walk!',
  ],
};
