// map.js — TileMap: built from a 2D array of tile codes (see TILE_TYPE in config.js).
//
//   0 grass        walkable              5 house        blocked
//   1 road         walkable, faster      6 door         walkable, delivery point
//   2 wall/tree    blocked               7 post office  blocked
//   3 water        blocked               8 office door  walkable, pickup point
//   4 bridge       walkable              9 mud          walkable, slow (2 steps)
//
// Buildings are not listed separately: each door tile (6/8) is linked to the
// block of house (5) / office (7) tiles directly above it. The level supplies
// per-house metadata (number, family name, roof colour) keyed by door position.
//
// Coordinates: (col, row) in tiles; world = pixels on the canvas.

import {
  COLS, ROWS, TILE, TILE_TYPE, WALKABLE_TILES, SPEED_MODIFIER, STEP_COST,
} from './config.js';

const { HOUSE, DOOR, OFFICE, OFFICE_DOOR, TREE, MUD } = TILE_TYPE;

/**
 * Turns rows of digit strings into a 2D array of tile codes.
 * Lets level files stay readable: '2000111...' -> [2,0,0,0,1,1,1,...].
 */
export function gridFromStrings(rows) {
  return rows.map((line) => [...line].map(Number));
}

export class TileMap {
  /**
   * @param grid    2D array [row][col] of tile codes, ROWS x COLS
   * @param houses  [{ id, name, color, door: [col, row] }]
   */
  constructor(grid, houses = []) {
    if (grid.length !== ROWS || grid.some((r) => r.length !== COLS)) {
      throw new Error(`TileMap: grid must be ${COLS}x${ROWS}`);
    }
    this.cols = COLS;
    this.rows = ROWS;
    this.tiles = grid.map((r) => r.slice());
    // Runtime blocks on top of the grid (e.g. a closed RoadBlock barricade).
    this.dynamicBlocked = new Uint8Array(COLS * ROWS);

    this.office = null;
    this.houses = [];
    this.doorLookup = new Map();
    this.linkBuildings(houses);
    this.buildings = [this.office, ...this.houses];

    // Cached list for the animated water shimmer.
    this.waterTiles = [];
    this.forEachTile((col, row, t) => { if (t === TILE_TYPE.WATER) this.waterTiles.push({ x: col, y: row }); });
  }

  // ------------------------------------------------------------- queries

  inBounds(col, row) { return col >= 0 && row >= 0 && col < COLS && row < ROWS; }

  /** Tile code at (col, row); out-of-bounds reads as a tree (solid). */
  getTile(col, row) { return this.inBounds(col, row) ? this.tiles[row][col] : TREE; }

  isWalkable(col, row) {
    return WALKABLE_TILES.has(this.getTile(col, row)) && !this.dynamicBlocked[this.index(col, row)];
  }

  /** Blocks / unblocks a tile at runtime (hazards). Out-of-bounds is ignored. */
  setBlocked(col, row, blocked) {
    if (this.inBounds(col, row)) this.dynamicBlocked[this.index(col, row)] = blocked ? 1 : 0;
  }

  /** Pixel position -> tile coordinates. */
  worldToTile(x, y) { return { col: Math.floor(x / TILE), row: Math.floor(y / TILE) }; }

  /** Tile -> pixel position of its top-left corner (or its centre). */
  tileToWorld(col, row, center = false) {
    const offset = center ? TILE / 2 : 0;
    return { x: col * TILE + offset, y: row * TILE + offset };
  }

  /** Movement speed multiplier for entering (col, row): road 1.2, grass 1.0, mud 0.5. */
  getSpeedModifier(col, row) { return SPEED_MODIFIER[this.getTile(col, row)] ?? 1; }

  /** Steps charged for entering (col, row): mud 2, everything else 1. */
  stepCost(col, row) { return STEP_COST[this.getTile(col, row)] ?? 1; }

  isMud(col, row) { return this.getTile(col, row) === MUD; }

  index(col, row) { return row * COLS + col; }

  buildingAtDoor(col, row) { return this.doorLookup.get(this.index(col, row)) ?? null; }
  isOfficeDoor(col, row) { return !!this.office && col === this.office.door.x && row === this.office.door.y; }
  house(id) { return this.houses.find((h) => h.id === id) ?? null; }

  forEachTile(fn) {
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) fn(col, row, this.tiles[row][col]);
  }

  // ------------------------------------------------------------ buildings

  /**
   * Finds every door, flood-fills the footprint above it and records the
   * building's bounding box: { x, y, w, h, door: {x, y}, ... }.
   */
  linkBuildings(houseMeta) {
    const metaByDoor = new Map(houseMeta.map((h) => [this.index(h.door[0], h.door[1]), h]));

    this.forEachTile((col, row, t) => {
      if (t !== DOOR && t !== OFFICE_DOOR) return;
      const bodyType = t === DOOR ? HOUSE : OFFICE;
      const rect = this.footprintAbove(col, row, bodyType);
      if (!rect) {
        console.warn(`TileMap: door at ${col},${row} has no building directly above it`);
        return;
      }
      const door = { x: col, y: row };
      let building;
      if (t === OFFICE_DOOR) {
        building = { ...rect, door, id: 0, name: 'Post Office', isOffice: true, color: '#b8322a' };
        this.office = building;
      } else {
        const meta = metaByDoor.get(this.index(col, row));
        if (!meta) console.warn(`TileMap: house door at ${col},${row} has no metadata`);
        building = { id: this.houses.length + 1, name: 'House', color: '#999', ...meta, ...rect, door };
        this.houses.push(building);
      }
      this.doorLookup.set(this.index(col, row), building);
    });

    if (!this.office) throw new Error('TileMap: level has no post office door (8)');
    this.houses.sort((a, b) => a.id - b.id);
  }

  /** Bounding box of the connected `type` tiles touching (col, row - 1). */
  footprintAbove(col, row, type) {
    if (this.getTile(col, row - 1) !== type) return null;
    const seen = new Set();
    const stack = [[col, row - 1]];
    let minX = col, maxX = col, minY = row - 1, maxY = row - 1;
    while (stack.length) {
      const [c, r] = stack.pop();
      const key = this.index(c, r);
      if (seen.has(key) || this.getTile(c, r) !== type) continue;
      seen.add(key);
      minX = Math.min(minX, c); maxX = Math.max(maxX, c);
      minY = Math.min(minY, r); maxY = Math.max(maxY, r);
      stack.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
    }
    const rect = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    if (seen.size !== rect.w * rect.h) console.warn(`TileMap: building above ${col},${row} is not a solid rectangle`);
    if (maxY !== row - 1) console.warn(`TileMap: door at ${col},${row} should sit below the building's bottom edge`);
    return rect;
  }
}
