// trips.js — per-trip route efficiency.
//
// A trip starts with a pickup at the Post Office and ends when:
//   'empty'    — the satchel is emptied and no letters are left to collect
//                (the final trip: the level ends at the last door)
//   'returned' — the player walks back onto the Post Office door. When the
//                satchel empties but letters still wait at the office, the
//                trip stays open until this return, because walking back is
//                part of a good multi-trip route
//   'hit'      — a hazard hits the player (a letter drops); the trip is
//                scored on what it delivered, and a new trip starts from
//                the hit position if letters are still carried
//
// For each trip:
//   actual     = steps taken since the pickup (incl. mud and knockback)
//   optimal    = bestRouteLength from the pickup point through the doors of
//                the letters delivered on this trip (+ the walk back to the
//                office if the trip ended there)
//   efficiency = optimal / actual, capped at 1.0
//   bonus      = TRIP_BONUS tier (PERFECT ROUTE / GOOD ROUTE / none)
// Trips that delivered nothing are not scored.

import { TRIP_BONUS } from './config.js';
import { bestRouteLength } from './pathfinding.js';

const sameTile = (a, b) => a.x === b.x && a.y === b.y;

export class TripTracker {
  /**
   * @param table   DistanceTable for the level
   * @param office  {x,y} Post Office door
   */
  constructor(table, office) {
    this.table = table;
    this.office = office;
    this.active = null;     // { from, startSteps, doors[] }
    this.completed = [];    // finished, scored trips
  }

  /** Mean efficiency of completed trips (null before the first one). */
  get averageEfficiency() {
    if (!this.completed.length) return null;
    return this.completed.reduce((sum, t) => sum + t.efficiency, 0) / this.completed.length;
  }

  get totalBonus() { return this.completed.reduce((sum, t) => sum + t.bonus, 0); }

  /** Called on every pickup; only the first one opens a trip. */
  start(steps, pickupTile) {
    if (!this.active) this.active = { from: { ...pickupTile }, startSteps: steps, doors: [] };
  }

  /** Remember a delivered door (each house counts once per trip). */
  recordDelivery(door) {
    if (this.active && !this.active.doors.some((d) => sameTile(d, door))) this.active.doors.push({ ...door });
  }

  /** Drop the open trip without scoring (e.g. all letters put back on the shelf). */
  cancel() { this.active = null; }

  /**
   * Closes the open trip and scores it.
   * @returns the trip record, or null if there was nothing to score
   */
  end(steps, reason) {
    const trip = this.active;
    this.active = null;
    if (!trip || !trip.doors.length) return null;

    const end = reason === 'returned' ? this.office : null;
    const { length: optimal, order } = bestRouteLength(trip.from, trip.doors, this.table, { end });
    const actual = Math.max(1, steps - trip.startSteps);
    const efficiency = Math.min(1, optimal / actual);
    const tier = TRIP_BONUS.find((t) => efficiency >= t.min - 1e-9);

    const record = {
      number: this.completed.length + 1,
      reason, actual, optimal, efficiency, order,
      bonus: tier?.bonus ?? 0,
      label: tier?.label ?? 'ROUTE',
    };
    this.completed.push(record);
    return record;
  }
}
