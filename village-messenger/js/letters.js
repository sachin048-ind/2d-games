// letters.js — MailBag: tracks every letter's state.
// Letter state: 'office' (waiting at the Post Office), 'bag', or 'delivered'.

export class MailBag {
  constructor(houseIds, capacity) {
    this.capacity = capacity;
    this.letters = houseIds.map((houseId, id) => ({ id, houseId, state: 'office' }));
  }

  get carried() { return this.letters.filter((l) => l.state === 'bag'); }
  get undelivered() { return this.letters.filter((l) => l.state !== 'delivered'); }
  get deliveredCount() { return this.letters.filter((l) => l.state === 'delivered').length; }
  get isFull() { return this.carried.length >= this.capacity; }
  allDelivered() { return this.letters.every((l) => l.state === 'delivered'); }
  hasWaiting() { return this.letters.some((l) => l.state === 'office'); }
  carriedHouseIds() { return new Set(this.carried.map((l) => l.houseId)); }

  /** Moves a letter between office and bag. Returns 'taken' | 'returned' | 'full' | null. */
  toggle(letter) {
    if (!letter || letter.state === 'delivered') return null;
    if (letter.state === 'bag') { letter.state = 'office'; return 'returned'; }
    if (this.isFull) return 'full';
    letter.state = 'bag';
    return 'taken';
  }

  /** Fills the bag in list order. Returns how many were taken. */
  takeAll() {
    let taken = 0;
    for (const l of this.letters) {
      if (this.isFull) break;
      if (l.state === 'office') { l.state = 'bag'; taken++; }
    }
    return taken;
  }

  /** Delivers every carried letter addressed to houseId. Returns count. */
  deliverTo(houseId) {
    let n = 0;
    for (const l of this.letters) {
      if (l.state === 'bag' && l.houseId === houseId) { l.state = 'delivered'; n++; }
    }
    return n;
  }

  /** Sends every carried letter back to the office (dog bite). Returns count. */
  returnAll() {
    let n = 0;
    for (const l of this.letters) if (l.state === 'bag') { l.state = 'office'; n++; }
    return n;
  }
}
