// planning.js — route-planning helpers. They give the player information,
// never the answer (except the Level 1 first-trip teaching path).
//
//   Target envelopes  a small bobbing envelope above every door you carry a
//                     letter for, in that letter's colour
//   Planning view     hold SHIFT: the map dims, target houses are numbered
//                     (by house number, not by visiting order) and
//                     straight-line distances are shown. The timer keeps
//                     running while you look: planning has a cost.
//   First-trip guide  Level 1 only: the optimal path for the first trip is
//                     drawn faintly as a teaching aid.
//
// Same split as the HUD: build*() reads game state, draw*() only draws.

import { TILE, CANVAS_W, CANVAS_H, COLORS } from './config.js';
import { bestRouteLength } from './pathfinding.js';
import { roundRect, circle, drawRoute } from './renderer.js';
import { TOP_BAR_H } from './hud.js';

const center = (tile) => ({ x: tile.x * TILE + TILE / 2, y: tile.y * TILE + TILE / 2 });
const tilesApart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / TILE; // straight line, in tiles

// ====================================================================
// Target envelopes
// ====================================================================

/** One entry per house you carry letters for: { door, color, count }. */
export function buildTargetMarkers(s) {
  const byHouse = new Map();
  for (const l of s.mail.carried) {
    const entry = byHouse.get(l.targetHouseId) ?? { door: s.map.house(l.targetHouseId).door, color: l.color, count: 0 };
    entry.count++;
    byHouse.set(l.targetHouseId, entry);
  }
  return [...byHouse.values()];
}

/** Small envelope bobbing above a door (×N badge if several letters go there). */
export function drawTargetEnvelope(ctx, marker, time) {
  const { x: cx } = center(marker.door);
  const bob = Math.sin(time * 4 + marker.door.x) * 3;
  const w = 20, h = 14;
  const x = cx - w / 2, y = marker.door.y * TILE - 58 + bob;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';                   // soft shadow
  ctx.beginPath(); ctx.ellipse(cx, marker.door.y * TILE - 40, 7 - bob * 0.5, 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = marker.color;
  roundRect(ctx, x, y, w, h, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';            // flap
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(x + 1.5, y + 1.5); ctx.lineTo(cx, y + h / 2 + 1); ctx.lineTo(x + w - 1.5, y + 1.5); ctx.stroke();
  if (marker.count > 1) {
    circle(ctx, x + w, y, 6, '#ffffff');
    ctx.fillStyle = '#222';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${marker.count}`, x + w, y + 0.5);
  }
  ctx.restore();
}

// ====================================================================
// Planning view (hold SHIFT)
// ====================================================================

/**
 * Targets = houses of carried letters; with an empty satchel, the houses of
 * every undelivered letter (to plan the next pickup). Distances are straight
 * lines in tiles: they ignore trees, water and mud on purpose.
 */
export function buildPlanningView(s) {
  const carried = s.mail.carried;
  const letters = carried.length ? carried : s.mail.undelivered;
  const houses = new Map();
  for (const l of letters) if (!houses.has(l.targetHouseId)) houses.set(l.targetHouseId, l.color);

  const player = { x: s.player.px, y: s.player.py };
  const targets = [...houses].map(([id, color]) => {
    const house = s.map.house(id);
    const pos = center(house.door);
    return { ...pos, number: house.id, name: house.name, color, dist: tilesApart(player, pos) };
  });
  const pairs = [];
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) pairs.push({ a: targets[i], b: targets[j], dist: tilesApart(targets[i], targets[j]) });
  }
  return {
    player,
    targets,
    pairs,
    office: center(s.map.office.door),
    mode: carried.length ? 'satchel' : 'queue',
  };
}

function distanceLabel(ctx, a, b, dist, color) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const text = dist.toFixed(1);
  ctx.font = '700 11px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
  roundRect(ctx, mx - w / 2, my - 8, w, 16, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, mx, my + 0.5);
}

/** Dims the map and overlays numbered targets with straight-line distances. */
export function drawPlanningView(ctx, view, time) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 20, 0.62)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Target-to-target lines (thin, dashed) and player-to-target lines (solid).
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  for (const { a, b } of view.pairs) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
  for (const t of view.targets) {
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(view.player.x, view.player.y); ctx.lineTo(t.x, t.y); ctx.stroke();
  }
  for (const { a, b, dist } of view.pairs) distanceLabel(ctx, a, b, dist, 'rgba(255, 255, 255, 0.8)');
  for (const t of view.targets) distanceLabel(ctx, view.player, t, t.dist, '#ffffff');

  // Numbered target houses (house numbers, not a visiting order).
  for (const t of view.targets) {
    circle(ctx, t.x, t.y, 13, t.color);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(t.x, t.y, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.fillText(String(t.number), t.x, t.y + 0.5);
  }

  // Post Office and the player
  ctx.strokeStyle = COLORS.officeMarker;
  ctx.lineWidth = 2;
  ctx.strokeRect(view.office.x - 11, view.office.y - 11, 22, 22);
  circle(ctx, view.player.x, view.player.y, 6, '#ffffff');

  // Caption: the timer is still running.
  const blink = Math.floor(time * 2) % 2 === 0;
  const caption = `PLANNING VIEW · ${view.mode === 'satchel' ? 'your satchel' : 'all remaining letters'} · straight-line distances in tiles`;
  ctx.font = '700 13px system-ui, sans-serif';
  const w = ctx.measureText(caption).width + 44;
  const y = TOP_BAR_H + 26;
  ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
  roundRect(ctx, CANVAS_W / 2 - w / 2, y - 13, w, 26, 8);
  ctx.fill();
  if (blink) circle(ctx, CANVAS_W / 2 - w / 2 + 14, y, 4, '#ff4a3a'); // "recording": time passes
  ctx.fillStyle = '#ffffff';
  ctx.fillText(caption, CANVAS_W / 2 + 8, y + 0.5);
  ctx.restore();
}

// ====================================================================
// First-trip teaching guide (Level 1)
// ====================================================================

/**
 * Optimal path for the first trip, from the Post Office door:
 *  - before the first pickup: for the letters E would hand you next
 *  - during the first trip: for exactly the letters taken on it
 * Includes the walk back if letters will still be waiting afterwards.
 * Returns null when the level doesn't teach it or the first trip is over.
 */
export function buildFirstTripGuide(s) {
  if (!s.level.teachFirstTrip || s.trips.completed.length > 0) return null;

  // During trip 1, every delivered letter belongs to it.
  const onTrip = s.mail.letters.filter((l) => l.state === 'carried' || l.state === 'delivered');
  const letters = onTrip.length ? onTrip : s.mail.queue.slice(0, s.mail.capacity);
  if (!letters.length) return null;

  const key = letters.map((l) => l.id).join(',');
  if (s.firstTripGuide?.key === key) return s.firstTripGuide;

  const office = s.map.office.door;
  const doors = [];
  for (const l of letters) {
    const d = s.map.house(l.targetHouseId).door;
    if (!doors.some((o) => o.x === d.x && o.y === d.y)) doors.push(d);
  }
  const lettersLeftAfter = s.mail.letters.length - letters.length;
  const end = lettersLeftAfter > 0 ? office : null;
  const { order, length } = bestRouteLength(office, doors, s.distances, { end });
  const stops = end ? [...order, end] : order;
  s.firstTripGuide = { key, length, path: s.distances.pathThrough(office, stops) };
  return s.firstTripGuide;
}

export function drawFirstTripGuide(ctx, guide) {
  drawRoute(ctx, [guide.path], { color: COLORS.teachRoute, width: 6, dash: [2, 9] });
}
