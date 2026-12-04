// renderer.js — all drawing, using canvas primitives only (no image files).
// Static terrain + buildings are pre-rendered ONCE per level to an offscreen
// canvas (getStaticLayer). Each frame only animated parts are drawn on top:
// water waves, door markers, dogs, the player and effects.

import { TILE, CANVAS_W, CANVAS_H, COLORS, TILE_TYPE as TT } from './config.js';

/** Deterministic 0..1 noise per tile, so decoration never flickers. */
function hash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function circle(g, x, y, r, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

// ---------------------------------------------------------------- terrain

function drawGrass(g, x, y) {
  const px = x * TILE, py = y * TILE;
  g.fillStyle = `hsl(${COLORS.grassHue}, 36%, ${38 + hash(x, y) * 5}%)`;
  g.fillRect(px, py, TILE, TILE);
  g.strokeStyle = 'rgba(30, 70, 20, 0.35)';
  g.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const tx = px + 4 + hash(x, y, i + 1) * 24, ty = py + 6 + hash(x, y, i + 7) * 22;
    g.beginPath();
    g.moveTo(tx, ty); g.lineTo(tx - 2, ty - 4);
    g.moveTo(tx, ty); g.lineTo(tx + 2, ty - 4);
    g.stroke();
  }
}

function drawFlowers(g, x, y) {
  const px = x * TILE, py = y * TILE;
  const colors = ['#f6d743', '#f28ab2', '#ffffff', '#c59df5'];
  for (let i = 0; i < 4; i++) {
    const fx = px + 5 + hash(x, y, i + 11) * 22, fy = py + 5 + hash(x, y, i + 17) * 22;
    circle(g, fx, fy, 2.5, colors[(i + Math.floor(hash(x, y) * 4)) % 4]);
    circle(g, fx, fy, 1, '#b5651d');
  }
}

// Tiles a road connects to seamlessly (no edge line between them).
const ROAD_LIKE = new Set([TT.ROAD, TT.DOOR, TT.OFFICE_DOOR, TT.BRIDGE]);

/** Sandy road with pebbles and darker edge lines where it meets other terrain. */
function drawRoad(g, map, x, y) {
  const px = x * TILE, py = y * TILE;
  g.fillStyle = COLORS.path;
  g.fillRect(px, py, TILE, TILE);
  g.fillStyle = 'rgba(120, 95, 50, 0.35)';
  for (let i = 0; i < 4; i++) {
    g.fillRect(px + hash(x, y, i + 3) * 26 + 3, py + hash(x, y, i + 9) * 26 + 3, 2, 2);
  }
  g.fillStyle = COLORS.roadEdge;
  const open = (nx, ny) => ROAD_LIKE.has(map.getTile(nx, ny));
  if (!open(x, y - 1)) g.fillRect(px, py, TILE, 2);
  if (!open(x, y + 1)) g.fillRect(px, py + TILE - 2, TILE, 2);
  if (!open(x - 1, y)) g.fillRect(px, py, 2, TILE);
  if (!open(x + 1, y)) g.fillRect(px + TILE - 2, py, 2, TILE);
}

/** Draws one tile by its code (buildings themselves are drawn afterwards). */
function drawTile(g, map, x, y) {
  const t = map.getTile(x, y);
  const px = x * TILE, py = y * TILE;
  const cx = px + TILE / 2, cy = py + TILE / 2;

  if (t === TT.WATER || t === TT.BRIDGE) {
    g.fillStyle = COLORS.water;
    g.fillRect(px, py, TILE, TILE);
    // Foam where water meets land.
    g.fillStyle = COLORS.foam;
    const land = (nx, ny) => ![TT.WATER, TT.BRIDGE].includes(map.getTile(nx, ny));
    if (land(x, y - 1)) g.fillRect(px, py, TILE, 3);
    if (land(x, y + 1)) g.fillRect(px, py + TILE - 3, TILE, 3);
    if (land(x - 1, y)) g.fillRect(px, py, 3, TILE);
    if (land(x + 1, y)) g.fillRect(px + TILE - 3, py, 3, TILE);
    if (t === TT.BRIDGE) {
      // Water on the left/right means the bridge runs north-south;
      // planks lie across the direction of travel, rails along it.
      const northSouth = map.getTile(x - 1, y) === TT.WATER || map.getTile(x + 1, y) === TT.WATER;
      g.fillStyle = COLORS.bridge;
      g.strokeStyle = '#6e4724';
      g.lineWidth = 1;
      if (northSouth) {
        g.fillRect(px + 2, py, TILE - 4, TILE);
        for (let i = 0; i < TILE; i += 6) {
          g.beginPath(); g.moveTo(px + 2, py + i + 0.5); g.lineTo(px + TILE - 2, py + i + 0.5); g.stroke();
        }
        g.fillStyle = COLORS.bridgeRail;
        g.fillRect(px, py, 3, TILE);
        g.fillRect(px + TILE - 3, py, 3, TILE);
      } else {
        g.fillRect(px, py + 2, TILE, TILE - 4);
        for (let i = 0; i < TILE; i += 6) {
          g.beginPath(); g.moveTo(px + i + 0.5, py + 2); g.lineTo(px + i + 0.5, py + TILE - 2); g.stroke();
        }
        g.fillStyle = COLORS.bridgeRail;
        g.fillRect(px, py, TILE, 3);
        g.fillRect(px, py + TILE - 3, TILE, 3);
      }
    }
    return;
  }

  drawGrass(g, x, y);
  switch (t) {
    case TT.GRASS:
      if (hash(x, y, 42) < 0.07) drawFlowers(g, x, y);
      break;
    case TT.ROAD:
    case TT.DOOR:
    case TT.OFFICE_DOOR:
      drawRoad(g, map, x, y);
      break;
    case TT.MUD: {
      g.fillStyle = COLORS.mud;
      roundRect(g, px + 1, py + 1, TILE - 2, TILE - 2, 6);
      g.fill();
      circle(g, px + 8 + hash(x, y, 2) * 14, py + 9 + hash(x, y, 4) * 12, 5, COLORS.mudDark);
      circle(g, px + 10 + hash(x, y, 5) * 14, py + 12 + hash(x, y, 6) * 12, 3, '#8a6338');
      break;
    }
    case TT.TREE: {
      circle(g, cx + 3, cy + 5, 13, 'rgba(0,0,0,0.25)');
      g.fillStyle = COLORS.trunk;
      g.fillRect(cx - 2, cy + 4, 4, 9);
      circle(g, cx, cy - 1, 13, COLORS.treeDark);
      circle(g, cx - 4, cy - 4, 8, COLORS.treeLight);
      circle(g, cx + 4, cy + 1, 6, '#357d35');
      circle(g, cx - 5, cy - 6, 3, 'rgba(255,255,255,0.18)');
      break;
    }
    default:
      break; // HOUSE / OFFICE: grass under the building sprite
  }
}

// -------------------------------------------------------------- buildings

function drawBuilding(g, b) {
  const x = b.x * TILE, y = b.y * TILE, w = b.w * TILE, h = b.h * TILE;
  const wallH = 14;
  const roofH = h - wallH;

  // Shadow
  g.fillStyle = 'rgba(0, 0, 0, 0.28)';
  g.fillRect(x + 5, y + 6, w, h);

  // Front wall with door and windows
  g.fillStyle = b.isOffice ? '#e8dcc4' : COLORS.wall;
  g.fillRect(x, y + roofH, w, wallH);
  const doorCx = b.door.x * TILE + TILE / 2;
  g.fillStyle = COLORS.door;
  g.fillRect(doorCx - 6, y + roofH + 2, 12, wallH - 2);
  circle(g, doorCx + 3, y + roofH + 8, 1.2, '#e0c060');
  g.fillStyle = '#7fb3d5';
  for (const wx of [x + 8, x + w - 18]) {
    if (Math.abs(wx + 5 - doorCx) > 14) g.fillRect(wx, y + roofH + 3, 10, 7);
  }

  // Roof with shingles and a ridge line
  g.fillStyle = b.color;
  g.fillRect(x - 2, y, w + 4, roofH);
  g.strokeStyle = 'rgba(0, 0, 0, 0.16)';
  g.lineWidth = 1;
  for (let ry = y + 6; ry < y + roofH; ry += 6) {
    g.beginPath(); g.moveTo(x - 2, ry + 0.5); g.lineTo(x + w + 2, ry + 0.5); g.stroke();
  }
  g.fillStyle = 'rgba(0, 0, 0, 0.22)';
  g.fillRect(x - 2, y + roofH / 2 - 1.5, w + 4, 3);
  g.fillStyle = 'rgba(255, 255, 255, 0.12)';
  g.fillRect(x - 2, y, w + 4, roofH / 2 - 1.5);
  // Chimney
  g.fillStyle = '#7a4a35';
  g.fillRect(x + w - 14, y + 3, 7, 9);

  const cx = x + w / 2, cy = y + roofH / 2;
  if (b.isOffice) {
    // "POST" sign with an envelope icon
    g.fillStyle = '#fdf6e3';
    roundRect(g, cx - 34, cy - 13, 68, 26, 5);
    g.fill();
    g.strokeStyle = '#7a1f18'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#ffffff';
    g.fillRect(cx - 28, cy - 7, 16, 12);
    g.strokeStyle = '#b8322a'; g.lineWidth = 1.5;
    g.strokeRect(cx - 28, cy - 7, 16, 12);
    g.beginPath(); g.moveTo(cx - 28, cy - 7); g.lineTo(cx - 20, cy); g.lineTo(cx - 12, cy - 7); g.stroke();
    g.fillStyle = '#7a1f18';
    g.font = 'bold 13px system-ui, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('POST', cx - 7, cy + 1);
  } else {
    // Family name painted on the roof
    g.font = 'bold 10px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    g.fillText(b.name.toUpperCase(), cx + 1, cy - 3);
    g.fillStyle = 'rgba(255, 255, 255, 0.95)';
    g.fillText(b.name.toUpperCase(), cx, cy - 4);

    // Number plate above the door (straddles the roof's bottom edge)
    const plateW = 18, plateH = 13, plateY = y + roofH - plateH + 4;
    g.fillStyle = '#fdf6e3';
    roundRect(g, doorCx - plateW / 2, plateY, plateW, plateH, 3);
    g.fill();
    g.strokeStyle = '#3a2a18'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#2b2b2b';
    g.font = 'bold 11px system-ui, sans-serif';
    g.fillText(String(b.id), doorCx, plateY + plateH / 2 + 0.5);
  }

  // Doormat on the doorstep
  g.fillStyle = b.isOffice ? '#a23a2c' : '#8b6b3e';
  g.fillRect(b.door.x * TILE + 7, b.door.y * TILE + 3, TILE - 14, 7);
}

/** Pre-renders terrain + buildings into an offscreen canvas. */
function buildStaticLayer(map) {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const g = canvas.getContext('2d');
  for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) drawTile(g, map, x, y);
  for (const b of map.buildings) drawBuilding(g, b);
  return canvas;
}

// One pre-rendered layer per level: restarts and menu visits reuse it.
const staticLayerCache = new Map();

/** Returns the cached static layer for `key` (e.g. level id), building it once. */
export function getStaticLayer(key, map) {
  if (!staticLayerCache.has(key)) staticLayerCache.set(key, buildStaticLayer(map));
  return staticLayerCache.get(key);
}

// ----------------------------------------------------------- dynamic layer

/**
 * Animated water: two sine-wave lines per water tile. The phase is based on
 * world x, so waves line up across neighbouring tiles and drift with time.
 * Drawn every frame on top of the static layer (the only animated terrain).
 */
export function drawWaterShimmer(ctx, map, time) {
  const STEP = 8; // px between wave samples
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (const { x, y } of map.waterTiles) {
    const px = x * TILE, py = y * TILE;
    for (let k = 0; k < 2; k++) {
      const baseY = py + 10 + k * 13;
      const phase = time * (2.2 + k * 0.6) + y * 1.7 + k * 2;
      ctx.strokeStyle = k ? COLORS.waveDim : COLORS.wave;
      ctx.beginPath();
      for (let sx = 0; sx <= TILE; sx += STEP) {
        const wx = px + sx;
        const wy = baseY + Math.sin(wx * 0.18 + phase) * 2;
        if (sx === 0) ctx.moveTo(wx + 3, wy); else ctx.lineTo(Math.min(wx, px + TILE - 3), wy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Green checkmark badge above a delivered house's door (just above the
 * number plate). `age` = seconds since delivery, used for a pop-in.
 */
export function drawDeliveredCheck(ctx, house, age) {
  const cx = house.door.x * TILE + TILE / 2;
  const cy = house.door.y * TILE - 38;
  // Pop-in: grow to 1.2x over 0.2s, settle back to 1x by 0.35s.
  const scale = age < 0.2 ? Math.max(0.01, (age / 0.2) * 1.2)
    : age < 0.35 ? 1.2 - ((age - 0.2) / 0.15) * 0.2
      : 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  circle(ctx, 0, 1.5, 9, 'rgba(0, 0, 0, 0.3)');
  circle(ctx, 0, 0, 9, COLORS.check);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 0); ctx.lineTo(-1, 3.5); ctx.lineTo(4.5, -3.5);
  ctx.stroke();
  ctx.restore();
}

/** Pulsing ring + bouncing arrow over a doorstep. */
export function drawDoorMarker(ctx, door, time, color, { arrow = true } = {}) {
  const cx = door.x * TILE + TILE / 2, cy = door.y * TILE + TILE / 2;
  const pulse = (Math.sin(time * 5) + 1) / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.5 + pulse * 0.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 10 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (!arrow) return;
  const ay = cy - 30 + Math.sin(time * 6) * 4;
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 7, ay - 6); ctx.lineTo(cx + 7, ay - 6); ctx.lineTo(cx, ay + 4);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
}

// The player sprite is drawn by Player.draw() in player.js.

export function drawDog(ctx, dog) {
  const cx = dog.x * TILE + TILE / 2, cy = dog.y * TILE + TILE / 2;
  const angle = Math.atan2(dog.vy, dog.vx);
  const leg = Math.sin(dog.anim) * 3;

  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 9, 12, 5, 0, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  // Legs
  ctx.fillStyle = '#5c3a1f';
  ctx.fillRect(4 + leg, -9, 4, 4); ctx.fillRect(4 - leg, 5, 4, 4);
  ctx.fillRect(-8 - leg, -9, 4, 4); ctx.fillRect(-8 + leg, 5, 4, 4);
  // Tail (wagging)
  ctx.strokeStyle = '#7a4c28'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, Math.sin(dog.anim * 2) * 5); ctx.stroke();
  ctx.lineCap = 'butt';
  // Body
  ctx.fillStyle = COLORS.dog;
  ctx.beginPath(); ctx.ellipse(0, 0, 11, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b4224';
  ctx.beginPath(); ctx.ellipse(-2, 0, 5, 4, 0, 0, Math.PI * 2); ctx.fill();
  // Head, ears, snout
  circle(ctx, 11, 0, 6.5, '#9a6a40');
  ctx.fillStyle = '#4a2d16';
  ctx.beginPath(); ctx.ellipse(9, -6, 3, 2, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(9, 6, 3, 2, -0.5, 0, Math.PI * 2); ctx.fill();
  circle(ctx, 17, 0, 2.2, '#222');
  ctx.restore();

  if (dog.alert) {
    ctx.fillStyle = '#fff';
    roundRect(ctx, cx - 6, cy - 32, 12, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#d62d20';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', cx, cy - 24);
  }
}

/** Draws a tile path (array or array of segments) through tile centres. */
export function drawRoute(ctx, segments, { color, width, dash = [], offset = 0 }) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash);
  for (const seg of segments) {
    if (seg.length < 2) continue;
    ctx.beginPath();
    seg.forEach((p, i) => {
      const x = p.x * TILE + TILE / 2 + offset, y = p.y * TILE + TILE / 2 + offset;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  ctx.restore();
}

export function drawToast(ctx, text, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '600 16px system-ui, sans-serif';
  const w = Math.min(CANVAS_W - 40, ctx.measureText(text).width + 36);
  const x = (CANVAS_W - w) / 2, y = 42; // just below the HUD top bar
  ctx.fillStyle = COLORS.toastBg;
  roundRect(ctx, x, y, w, 34, 10);
  ctx.fill();
  ctx.fillStyle = COLORS.toastInk;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, CANVAS_W / 2, y + 17, w - 20);
  ctx.restore();
}

/** Big popup (e.g. PERFECT ROUTE): pops in, then rises and fades out. */
export function drawBanner(ctx, b) {
  const age = b.maxLife - b.life;
  const scale = age < 0.15 ? 0.6 + (age / 0.15) * 0.55 : age < 0.3 ? 1.15 - ((age - 0.15) / 0.15) * 0.15 : 1;
  const alpha = Math.min(1, b.life / 0.4);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(CANVAS_W / 2, 160 - age * 22); // drift upward
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.85)';
  ctx.strokeText(b.title, 0, 0);
  ctx.fillStyle = b.color;
  ctx.fillText(b.title, 0, 0);
  if (b.subtitle) {
    ctx.font = '600 15px system-ui, sans-serif';
    const w = ctx.measureText(b.subtitle).width + 24;
    ctx.fillStyle = 'rgba(20, 16, 12, 0.8)';
    roundRect(ctx, -w / 2, 26, w, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.fillText(b.subtitle, 0, 39.5);
  }
  ctx.restore();
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.7);
  }
  ctx.globalAlpha = 1;
}
