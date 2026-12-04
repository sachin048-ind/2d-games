// config.js — global constants shared by every module.
// Changing values here tunes the whole game without touching logic.

// ------------------------------------------------------------------ canvas
export const TILE = 32;                  // tile size in pixels
export const COLS = 30;                  // grid width  (30 * 32 = 960)
export const ROWS = 20;                  // grid height (20 * 32 = 640)
export const CANVAS_W = COLS * TILE;     // 960
export const CANVAS_H = ROWS * TILE;     // 640

// ---------------------------------------------------------------- movement
export const PLAYER_SPEED = 6.5;         // tiles per second on normal ground
export const MUD_SLOWDOWN = 0.45;        // speed multiplier while stepping into mud
export const MAX_DT = 0.05;              // clamp frame delta (tab switches, hitches)

// ----------------------------------------------------------------- hazards
export const BITE_PENALTY_STEPS = 10;
export const DOG_HIT_RADIUS = 0.7;       // in tiles, centre-to-centre
export const DOG_ALERT_RADIUS = 3;       // dogs show "!" when the player is this close

// ------------------------------------------------------------------ timers (seconds)
export const TIMERS = Object.freeze({
  LEVEL1_LIMIT: 0,          // 0 = untimed (tutorial)
  LEVEL2_LIMIT: 80,         // par (146 steps) is ~22s of pure walking
  BITE_INVULN: 1.6,         // grace period after a dog bite
  TOAST: 2.6,               // on-screen message duration
  HINT: 4,                  // tutorial hint duration
  WARNING: 10,              // countdown ticks during the last N seconds
  DANGER: 15,               // HUD timer turns red below this
});

// ------------------------------------------------------------------ colors
export const COLORS = Object.freeze({
  background: '#1d1a16',
  grassHue: 100,            // grass is drawn as hsl(grassHue, 36%, 38–43%)
  path: '#d6c08a',
  water: '#3b78c2',
  foam: 'rgba(220, 240, 255, 0.55)',
  bridge: '#9c6b3c',
  bridgeRail: '#5a391c',
  mud: '#6e4b2a',
  mudDark: '#563820',
  treeDark: '#2c6a2c',
  treeLight: '#3a8a3a',
  trunk: '#5b3a1e',
  office: '#b8322a',
  wall: '#efe3c8',
  door: '#5a3a1e',
  uniform: '#2e5aa8',
  cap: '#1f3c78',
  skin: '#f2c79b',
  mailbag: '#8b5a2b',
  dog: '#8a5a33',
  officeMarker: '#ffd54a',
  optimalRoute: 'rgba(255, 205, 40, 0.95)',
  playerRoute: 'rgba(40, 120, 255, 0.7)',
  toastBg: 'rgba(25, 22, 18, 0.85)',
  toastInk: '#fff6e0',
  placeholderInk: '#f3e9d6',
});

// ---------------------------------------------------------------- terrain
// Terrain characters used by level definitions.
export const T = Object.freeze({
  GRASS: '.',
  PATH: '=',
  TREE: 'T',
  WATER: '~',
  BRIDGE: 'b',
  MUD: ',',
  FLOWER: '*',
  FENCE: 'f',
});

export const SOLID_TERRAIN = new Set([T.TREE, T.WATER, T.FENCE]);

// Step cost of ENTERING a tile. Anything not listed costs 1.
// The optimal-route solver uses the exact same table, so scoring is fair.
export const TERRAIN_COST = Object.freeze({ [T.MUD]: 2 });

// ----------------------------------------------------------------- scoring
// Efficiency (par / steps) thresholds, best first.
export const GRADES = [
  { min: 1.0, grade: 'S', label: 'Perfect route!' },
  { min: 0.9, grade: 'A', label: 'Excellent' },
  { min: 0.8, grade: 'B', label: 'Good' },
  { min: 0.65, grade: 'C', label: 'Could be shorter' },
  { min: 0, grade: 'D', label: 'Lots of wasted steps' },
];

export const DIRS = Object.freeze({
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
});
