// level1.js — "Morning Round" (tutorial). Hand-designed 30x20 village.
//
// Tile codes (see map.js): 0 grass · 1 road · 2 tree/wall · 3 water · 4 bridge
//   5 house · 6 house door · 7 post office · 8 post office door · 9 mud
//
// Layout notes:
//  - Post Office sits in the centre; its door (8) opens onto the middle road.
//  - Houses 1–3 are north of the river; houses 4–5 are south of it and can
//    only be reached over the single bridge (col 21), so their order matters.
//  - Tree groves beside House 1, House 3 and east of the Post Office force
//    detours: the obvious road is not always the shortest route.
//  - Roads (1) are 20% faster to walk on but cost the same steps as grass.

import { LEVEL_TUNING } from '../config.js';
import { gridFromStrings } from '../map.js';

export default {
  id: 1,
  name: 'Morning Round',
  tag: 'Tutorial',
  // capacity: omitted -> SATCHEL_CAPACITY (3)
  // Read from config each time a level starts, so the F2 panel can tune it.
  get timeLimit() { return LEVEL_TUNING[1].TIME_LIMIT; },
  showPar: true,
  tutorial: true,
  guidedTutorial: true, // step-by-step instruction boxes (tutorial.js)
  teachFirstTrip: true, // faint optimal path for the first trip
  grid: gridFromStrings([
    '222222222222222222222222222222', // 0
    '200000022000000000000020000002', // 1
    '200555022000200000000020555002', // 2   House 1 (west)        House 2 (east)
    '200555022000200000000020555002', // 3
    '200060022000200000000000060002', // 4   doors
    '211111111111111111111111111112', // 5   north road
    '200000000010000002220100000002', // 6
    '200000220010077772220100000222', // 7   Post Office (centre), grove east of it
    '200555220010077772220100000222', // 8   House 3
    '200555220010077772220100000222', // 9
    '200060000010000800000100000002', // 10  House 3 door · Post Office door
    '211111111111111111111111111112', // 11  middle road
    '222222200000000000000100000002', // 12  riverbank trees
    '233333333333333333333433333332', // 13  river — one bridge at col 21
    '233333333333333333333433333332', // 14
    '200055500222222220000100555002', // 15  House 4 (south-west) · grove · House 5
    '200055500222222220000100555002', // 16
    '211116111111111111111111161112', // 17  south road with doors
    '200000000000000000000000000002', // 18
    '222222222222222222222222222222', // 19
  ]),
  houses: [
    { id: 1, name: 'Baker', color: '#c0504d', door: [4, 4] },
    { id: 2, name: 'Miller', color: '#4f81bd', door: [25, 4] },
    { id: 3, name: 'Fletcher', color: '#9b59b6', door: [4, 10] },
    { id: 4, name: 'Cooper', color: '#e67e22', door: [5, 17] },
    { id: 5, name: 'Thatcher', color: '#16a085', door: [25, 17] },
  ],
  // Letter queue, picked up front-first with E at the Post Office door.
  //  step 2–3: E hands out the first letter alone (No.3 Fletcher, close by)
  //  step 4:   E hands out the next three (houses 1, 2, 3). Queue order
  //            1>2>3 wastes 18 steps; the best order is 2>1>3
  //  step 5:   the last two go south over the bridge (houses 4 and 5)
  letters: [
    { house: 3 },
    { house: 1 },
    { house: 2 },
    { house: 3 },
    { house: 4 },
    { house: 5 },
  ],
  hazards: [], // tutorial: no hazards
  get intro() { return [
    'Welcome, new messenger! Instruction boxes at the bottom of the screen guide you step by step.',
    `There are <b>6 letters</b> and <b>${LEVEL_TUNING[1].TIME_LIMIT} seconds</b>. The clock stays <b>paused</b> during the first three steps.`,
    'Score = <b>Par ÷ your steps</b>. Par is the shortest possible route, so plan before you walk!',
  ]; },
};
