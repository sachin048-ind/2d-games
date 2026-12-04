// config.js — global constants shared by every module.
// Changing values here tunes the whole game without touching logic.

// ------------------------------------------------------------------ canvas
export const TILE = 32;                  // tile size in pixels
export const COLS = 30;                  // grid width  (30 * 32 = 960)
export const ROWS = 20;                  // grid height (20 * 32 = 640)
export const CANVAS_W = COLS * TILE;     // 960
export const CANVAS_H = ROWS * TILE;     // 640

// ------------------------------------------------------------------- fonts
// One UI font everywhere: the same stack as --font-ui in css/style.css.
export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Ubuntu, sans-serif';
export const MONO_FAMILY = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
/** Canvas font string, e.g. font(14, 700) -> '700 14px system-ui, …'. */
export const font = (size, weight = 400) => `${weight} ${size}px ${FONT_FAMILY}`;
export const monoFont = (size, weight = 400) => `${weight} ${size}px ${MONO_FAMILY}`;

export const MAX_DT = 0.05;              // clamp frame delta (tab switches, hitches)

// ------------------------------------------------------------------ colors
export const COLORS = Object.freeze({
  background: '#1d1a16',
  grassHue: 100,            // grass is drawn as hsl(grassHue, 36%, 38–43%)
  path: '#d6c08a',          // sandy road
  roadEdge: 'rgba(110, 82, 40, 0.55)',
  water: '#3b78c2',
  foam: 'rgba(220, 240, 255, 0.55)',
  wave: 'rgba(255, 255, 255, 0.38)',
  waveDim: 'rgba(255, 255, 255, 0.2)',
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
  check: '#2e9e4f',          // delivered-house checkmark
  perfect: '#ffd23f',        // trip popups
  good: '#7ee081',
  meh: '#f3e9d6',
  penalty: '#ff6b5a',        // -3s Wrong House, bite popups
  optimalRoute: 'rgba(255, 205, 40, 0.95)',
  playerRoute: 'rgba(40, 120, 255, 0.7)',
  liveRoute: 'rgba(60, 220, 255, 0.9)',  // F4 best route for the satchel
  teachRoute: 'rgba(255, 255, 255, 0.32)', // Level 1 first-trip guide (faint dots)
  toastBg: 'rgba(25, 22, 18, 0.85)',
  toastInk: '#fff6e0',
  placeholderInk: '#f3e9d6',
});

// ------------------------------------------------------------------ tiles
// Tile codes used in level grids (see js/levels/*.js).
export const TILE_TYPE = Object.freeze({
  GRASS: 0,        // walkable
  ROAD: 1,         // walkable, faster
  TREE: 2,         // wall / tree, blocked
  WATER: 3,        // blocked
  BRIDGE: 4,       // walkable
  HOUSE: 5,        // blocked (building footprint)
  DOOR: 6,         // walkable, delivery point (doorstep below a house)
  OFFICE: 7,       // blocked (post office footprint)
  OFFICE_DOOR: 8,  // walkable, pickup point
  MUD: 9,          // walkable, slow (Level 2)
});

export const WALKABLE_TILES = new Set([
  TILE_TYPE.GRASS, TILE_TYPE.ROAD, TILE_TYPE.BRIDGE,
  TILE_TYPE.DOOR, TILE_TYPE.OFFICE_DOOR, TILE_TYPE.MUD,
]);

// Step cost of ENTERING a tile (anything unlisted = 1). Speed only changes
// how fast you walk; steps are what scoring counts. The optimal-route solver
// uses this same table, so Par is always reachable. (Not live-tunable: Par
// is computed once per level.)
export const STEP_COST = Object.freeze({ [TILE_TYPE.MUD]: 2 });

// ==========================================================================
// TUNING — every gameplay number. Plain (mutable) objects so the F2 debug
// panel can change them while playing; TUNING_DEFAULTS keeps the originals.
// Code reads these at the moment it needs them, so live edits take effect
// immediately (time limits and lives apply from the next level start).
// Balance targets and how the timers were derived: see tools/balance.js.
// ==========================================================================

export const PLAYER = {
  SPEED: 6.5,               // tiles per second on grass (× SPEED_MODIFIER)
  HITBOX: 20,               // px, square AABB
  CORNER_ASSIST: 12,        // px of misalignment forgiven when entering 1-tile gaps
  WALK_FRAME_TIME: 0.14,    // seconds per walk-bob frame
};

// Movement speed multiplier for the tile under the player (unlisted = 1.0).
export const SPEED_MODIFIER = {
  [TILE_TYPE.ROAD]: 1.2,
  [TILE_TYPE.GRASS]: 1.0,
  [TILE_TYPE.MUD]: 0.5,
};

export const SATCHEL_CAPACITY = 3;       // letters carried at once (levels may override)

export const LEVEL_TUNING = {
  1: {
    TIME_LIMIT: 65,         // s; frozen during steps 1–3. New player finishes with ~25 s left (tools/balance.js)
  },
  2: {
    TIME_LIMIT: 56,         // s; only finishable at >= ~75% route efficiency (tools/balance.js)
    LIVES: 3,
    DOG_BRIDGE_SPEED: 2.6,  // tiles/s, dog guarding the centre bridge exit
    DOG_MUD_SPEED: 2.2,     // tiles/s, dog on the north mud field
    CART_NORTH_SPEED: 6,    // tiles/s, cart on the north main road
    CART_SOUTH_SPEED: 5.5,  // tiles/s, cart on the south main road
  },
};

export const HAZARDS = {
  DOG_CHASE_RADIUS: 4,       // tiles: a patrolling dog starts chasing inside this
  DOG_GIVE_UP_RADIUS: 5.5,   // tiles: and walks back to its route beyond this
  DOG_CHASE_FACTOR: 1.35,    // chase speed = patrol speed × this
  DOG_SPEED_SCALE: 1,        // global multiplier on every dog's speed
  DOG_BOX: 18,               // px, dog AABB
  CART_SPEED_SCALE: 1,       // global multiplier on every cart's speed
  CART_LENGTH: 28,           // px, cart AABB along its lane
  CART_WIDTH: 22,            // px, cart AABB across its lane
  ROADBLOCK_PERIOD: 8,       // seconds between barricade toggles
  ROADBLOCK_WARNING: 1.5,    // seconds of blinking before a toggle
  KNOCKBACK_TILES: 1,        // a hit shoves the player this far…
  KNOCKBACK_TIME: 0.15,      // …over this many seconds
};

// Seconds.
export const TIMERS = {
  HIT_INVULN: 1.5,           // invulnerable (blinking) after a hazard hit
  WRONG_DOOR_PENALTY: 3,     // seconds added for pressing E at the wrong house
  TOAST: 2.6,                // on-screen message duration
  HINT: 4,                   // tutorial hint duration
  WARNING: 10,               // warning beeps during the last N seconds
  DANGER: 15,                // HUD timer turns red below this
};

export const TUTORIAL = {
  MOVE_TILES: 5,             // step 1 goal
  DONE_FLASH: 1.0,           // s the ✓ shows before the next step
  RESULT_FLASH: 4.0,         // s step 4 keeps its efficiency result up
};

export const FX = {
  HIT_SHAKE: 0.3,            // s of screen shake on a hazard hit
  WRONG_DOOR_SHAKE: 0.15,    // s of screen shake on a wrong door
  BURST_PARTICLES: 16,       // particles per delivery burst
};

export const SCORE = {
  DELIVERY: 100,             // base points per delivered letter
  EFFICIENCY_MAX: 1000,      // × (par / steps) at level end
  TIME_BONUS_PER_SEC: 10,    // per second left on timed levels
  BITE_PENALTY: 50,          // per hazard hit
  SAFE_DELIVERY: 200,        // level end bonus: no lives lost (levels with lives)
};

// Per-trip route bonus by efficiency (optimal / actual), best tier first.
export const TRIP_BONUS = [
  { min: 0.95, bonus: 150, label: 'PERFECT ROUTE' },
  { min: 0.8, bonus: 75, label: 'GOOD ROUTE' },
];

// Victory star rating: per level, EFFICIENCY_WEIGHT × efficiency (par / steps)
// + the rest × share of time left; averaged over the run, then compared.
export const STARS = { THREE: 0.85, TWO: 0.65, EFFICIENCY_WEIGHT: 0.75 };

// Efficiency (par / steps) thresholds, best first.
export const GRADES = [
  { min: 1.0, grade: 'S', label: 'Perfect route!' },
  { min: 0.9, grade: 'A', label: 'Excellent' },
  { min: 0.8, grade: 'B', label: 'Good' },
  { min: 0.65, grade: 'C', label: 'Could be shorter' },
  { min: 0, grade: 'D', label: 'Lots of wasted steps' },
];

// Assumptions used by tools/balance.js to derive the time limits.
export const BALANCE = {
  STOP_SECONDS: 1.2,              // a competent player at each pickup / delivery (E, pick letters, glance)
  NEW_PLAYER_STOP_SECONDS: 2.0,   // a new player hesitates, reads and checks the map
  NEW_PLAYER_EFFICIENCY: 0.72,    // a new player's route quality on Level 1
  HAZARD_TIME_FACTOR: 1.5,        // Level 2: waiting for carts, skirting dogs adds ~50% walking time
  BARRICADE_WAIT: 3,              // s expected wait per centre-bridge crossing
  L1_TARGET_SECONDS_LEFT: 25,     // a new player should finish Level 1 with this left
  L2_REQUIRED_EFFICIENCY: 0.75,   // Level 2 should only be finishable at or above this
};

/** The tunable groups (what the F2 panel edits). */
export const TUNABLE = { PLAYER, SPEED_MODIFIER, LEVEL_TUNING, HAZARDS, TIMERS, TUTORIAL, FX, SCORE, STARS };

/** Untouched copy of every tunable value, for "reset to defaults". */
export const TUNING_DEFAULTS = structuredClone(TUNABLE);

/** Restores every tunable group to its default values (in place). */
export function resetTuning() {
  for (const [name, group] of Object.entries(TUNABLE)) {
    const defaults = structuredClone(TUNING_DEFAULTS[name]);
    for (const key of Object.keys(group)) group[key] = defaults[key];
  }
}

export const DIRS = Object.freeze({
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
});
