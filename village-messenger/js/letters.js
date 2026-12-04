// letters.js — Letter and LetterManager.
//
// Each level defines a queue of letters: [{ house, priority? }, ...].
// Priority (urgent) letters move to the front of the queue and carry a red
// stamp. A letter's colour is its target house's roof colour, so envelopes,
// HUD chips and door markers all match.
//
// Letter.state: 'office' (waiting in the queue) | 'carried' | 'delivered'
//
// Events (subscribe with onPickup / onDeliver / onWrongDoor):
//   pickup    (letters[])        letters moved into the satchel
//   deliver   (letter, house)    a letter handed in at its house
//   wrongDoor (house)            E pressed at a house with no letter for it

import { SATCHEL_CAPACITY } from './config.js';

export class Letter {
  constructor({ id, targetHouseId, color, priority = false }) {
    this.id = id;                       // also its position in the level's queue
    this.targetHouseId = targetHouseId;
    this.color = color;
    this.priority = priority;
    this.state = 'office';
  }
}

export class LetterManager {
  /**
   * @param queue     level.letters: [{ house, priority? }]
   * @param map       TileMap (for house colours)
   * @param capacity  satchel size (defaults to SATCHEL_CAPACITY)
   */
  constructor(queue, map, capacity = SATCHEL_CAPACITY) {
    this.capacity = capacity;
    const letters = queue.map((def, id) => new Letter({
      id,
      targetHouseId: def.house,
      color: map.house(def.house)?.color ?? '#999',
      priority: !!def.priority,
    }));
    // Queue order: urgent letters first, otherwise as listed by the level.
    this.letters = letters.sort((a, b) => (b.priority - a.priority) || (a.id - b.id));
    this.listeners = { pickup: [], deliver: [], wrongDoor: [] };
  }

  // -------------------------------------------------------------- events

  onPickup(fn) { this.listeners.pickup.push(fn); }
  onDeliver(fn) { this.listeners.deliver.push(fn); }
  onWrongDoor(fn) { this.listeners.wrongDoor.push(fn); }
  emit(name, ...args) { for (const fn of this.listeners[name]) fn(...args); }

  // ------------------------------------------------------------- queries

  /** Letters still waiting at the Post Office, in queue order. */
  get queue() { return this.letters.filter((l) => l.state === 'office'); }
  get carried() { return this.letters.filter((l) => l.state === 'carried'); }
  /** Waiting + carried letters, in queue order (the Post Office panel list). */
  get undelivered() { return this.letters.filter((l) => l.state !== 'delivered'); }
  get deliveredCount() { return this.letters.filter((l) => l.state === 'delivered').length; }
  get isFull() { return this.carried.length >= this.capacity; }
  allDelivered() { return this.letters.every((l) => l.state === 'delivered'); }
  hasWaiting() { return this.queue.length > 0; }
  /** True when every letter addressed to houseId has been delivered. */
  isHouseComplete(houseId) {
    return this.letters.every((l) => l.targetHouseId !== houseId || l.state === 'delivered');
  }
  carriedHouseIds() { return new Set(this.carried.map((l) => l.targetHouseId)); }

  /** First carried letter for each target house (for colour-matched door markers). */
  carriedByHouse() {
    const byHouse = new Map();
    for (const l of this.carried) if (!byHouse.has(l.targetHouseId)) byHouse.set(l.targetHouseId, l);
    return byHouse;
  }

  // ------------------------------------------------------------- actions

  /**
   * E at the Post Office door: take letters from the front of the queue until
   * the satchel holds `limit` (default: full capacity). Returns
   * { taken, reason } where reason is 'full' | 'empty' | null.
   */
  pickUp(limit = this.capacity) {
    const max = Math.min(limit, this.capacity);
    if (this.carried.length >= max) return { taken: [], reason: 'full' };
    if (!this.hasWaiting()) return { taken: [], reason: 'empty' };
    const taken = [];
    for (const l of this.queue) {
      if (this.carried.length >= max) break;
      l.state = 'carried';
      taken.push(l);
    }
    this.emit('pickup', taken);
    return { taken, reason: null };
  }

  /**
   * Number keys at the counter: move one letter between queue and satchel.
   * Returns 'taken' | 'returned' | 'full' | null.
   */
  toggle(letter) {
    if (!letter || letter.state === 'delivered') return null;
    if (letter.state === 'carried') { letter.state = 'office'; return 'returned'; }
    if (this.isFull) return 'full';
    letter.state = 'carried';
    this.emit('pickup', [letter]);
    return 'taken';
  }

  /**
   * E at a house door: deliver every carried letter for that house.
   * Emits deliver per letter, or wrongDoor if none match. Returns delivered letters.
   */
  deliverAt(house) {
    const matching = this.carried.filter((l) => l.targetHouseId === house.id);
    if (!matching.length) {
      this.emit('wrongDoor', house);
      return [];
    }
    for (const l of matching) {
      l.state = 'delivered';
      this.emit('deliver', l, house);
    }
    return matching;
  }

  /**
   * Hazard hit: one random carried letter falls out and goes back to the
   * Post Office queue (keeping its original queue position). Returns it, or null.
   */
  dropRandom(random = Math.random) {
    const carried = this.carried;
    if (!carried.length) return null;
    const letter = carried[Math.floor(random() * carried.length)];
    letter.state = 'office';
    return letter;
  }

  /** Every carried letter goes back to the queue (in their original order). */
  returnAll() {
    const carried = this.carried;
    for (const l of carried) l.state = 'office';
    return carried.length;
  }
}
