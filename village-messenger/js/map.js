// map.js — TileMap: terrain grid, building footprints, collision and costs.

import { COLS, ROWS, T, SOLID_TERRAIN, TERRAIN_COST } from './config.js';

/** Adds the doorstep tile (below the bottom-centre of the footprint). */
function withDoor(building) {
  return {
    ...building,
    door: { x: building.x + Math.floor(building.w / 2), y: building.y + building.h },
  };
}

export class TileMap {
  constructor(level) {
    this.cols = COLS;
    this.rows = ROWS;

    // Grass field with a tree border.
    this.tiles = Array.from({ length: ROWS }, (_, y) =>
      Array.from({ length: COLS }, (_, x) =>
        x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1 ? T.TREE : T.GRASS,
      ),
    );
    for (const [char, x, y, w, h] of level.terrain) this.fillRect(char, x, y, w, h);

    this.office = withDoor({ ...level.postOffice, id: 0, name: 'Post Office', isOffice: true, color: '#b8322a' });
    this.houses = level.houses.map(withDoor);
    this.buildings = [this.office, ...this.houses];

    // Building footprints are solid; doorsteps become path tiles.
    this.blocked = new Uint8Array(COLS * ROWS);
    this.doorLookup = new Map();
    for (const b of this.buildings) {
      for (let y = b.y; y < b.y + b.h; y++) {
        for (let x = b.x; x < b.x + b.w; x++) this.blocked[this.index(x, y)] = 1;
      }
      const { x, y } = b.door;
      if (this.tiles[y][x] === T.GRASS || this.tiles[y][x] === T.FLOWER) this.tiles[y][x] = T.PATH;
      this.doorLookup.set(this.index(x, y), b);
    }

    // Cached list for the animated water shimmer.
    this.waterTiles = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) if (this.tiles[y][x] === T.WATER) this.waterTiles.push({ x, y });
    }
  }

  fillRect(char, x, y, w, h) {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) if (this.inBounds(i, j)) this.tiles[j][i] = char;
    }
  }

  index(x, y) { return y * COLS + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }
  terrainAt(x, y) { return this.inBounds(x, y) ? this.tiles[y][x] : T.TREE; }

  isWalkable(x, y) {
    if (!this.inBounds(x, y)) return false;
    return !SOLID_TERRAIN.has(this.tiles[y][x]) && !this.blocked[this.index(x, y)];
  }

  /** Steps charged for entering tile (x, y). */
  stepCost(x, y) { return TERRAIN_COST[this.terrainAt(x, y)] ?? 1; }
  isMud(x, y) { return this.terrainAt(x, y) === T.MUD; }

  buildingAtDoor(x, y) { return this.doorLookup.get(this.index(x, y)) ?? null; }
  isOfficeDoor(x, y) { return x === this.office.door.x && y === this.office.door.y; }
  house(id) { return this.houses.find((h) => h.id === id) ?? null; }
}
