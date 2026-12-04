// tutorial.js — Level 1 step-by-step tutorial.
//
// Steps advance when their goal is met (the game reports events):
//   1 MOVE     move 5 tiles (warm-up: not counted as steps)  timer paused
//   2 PICKUP   press E at the Post Office door (1 letter)    timer paused
//   3 DELIVER  press E at the glowing house's door           timer paused
//   4 TRIP     carry 3 letters, deliver, return to the office -> efficiency shown
//   5 FREE     deliver the remaining letters before time runs out
//
// After a step's goal is met, its box shows "✓" briefly (longer for step 4,
// which shows the trip's efficiency) before the next step appears.
//
// Same split as the HUD: Tutorial.view() returns display data; drawTutorialBox()
// only draws it.

import { CANVAS_W, CANVAS_H } from './config.js';
import { roundRect, circle } from './renderer.js';

const MOVE_TILES = 5;
const DONE_FLASH = 1.0;       // seconds the ✓ shows before the next step
const RESULT_FLASH = 4.0;     // step 4 keeps its efficiency result up longer

const STEPS = [
  { id: 'move', title: 'Move with WASD / Arrows', text: `Walk ${MOVE_TILES} tiles to warm up.`, pausesTimer: true },
  { id: 'pickup', title: 'Press E at the Post Office door to pick up letters', text: 'Stand on the red doormat and press E. You get one letter for now.', pausesTimer: true, pickupLimit: 1 },
  { id: 'deliver', title: 'Deliver to the glowing house: press E at its door', text: 'Follow the coloured ring and the bobbing envelope.', pausesTimer: true, pickupLimit: 1 },
  { id: 'trip', title: 'Carry 3 letters: plan the shortest order!', text: 'Go back, press E for 3 letters, deliver them all, then return to the Post Office. Hold Shift to plan.' },
  { id: 'free', title: 'Free play', text: 'Deliver the remaining letters before the timer ends.' },
];

export class Tutorial {
  constructor() {
    this.index = 0;
    this.tiles = 0;
    this.flash = 0;             // >0 while showing the ✓ for the finished step
    this.tripPickedUp = false;  // step 4: its trip starts with a pickup in that step
    this.result = null;         // step 4: { efficiency, label, bonus, actual, optimal }
  }

  get step() { return STEPS[this.index]; }
  get completing() { return this.flash > 0; }

  // ------------------------------------------------------------- rules

  /** Timer is frozen during steps 1–3 (including their ✓ flash). */
  get pausesTimer() { return !!this.step.pausesTimer; }

  /** Max letters E may hand out right now (null = satchel capacity). */
  get pickupLimit() { return this.step.pickupLimit ?? null; }

  /** Step 1 is a warm-up: its tiles are not counted as steps. */
  get inWarmup() { return this.index === 0 && !this.completing; }

  /** Number keys (choose letters) unlock once the guided steps are over. */
  get allowsLetterChoice() { return this.index >= 3; }

  // ------------------------------------------------------------ events

  /** Returns true on the tile that finishes the warm-up (step 1). */
  onTileEntered() {
    if (this.is('move') && ++this.tiles >= MOVE_TILES) {
      this.complete();
      return true;
    }
    return false;
  }

  onPickup() {
    if (this.is('pickup')) this.complete();
    if (this.is('trip')) this.tripPickedUp = true;
  }

  onDeliver() {
    if (this.is('deliver')) this.complete();
  }

  /** A scored trip ended (see trips.js). Step 4 only counts its own trip. */
  onTripEnd(trip) {
    if (!this.is('trip') || !this.tripPickedUp) return;
    this.result = trip;
    this.complete(RESULT_FLASH);
  }

  update(dt) {
    if (this.flash <= 0) return;
    this.flash -= dt;
    if (this.flash <= 0 && this.index < STEPS.length - 1) {
      this.index++;
      this.flash = 0;
    }
  }

  is(id) { return this.step.id === id && !this.completing; }
  complete(seconds = DONE_FLASH) { this.flash = seconds; }

  // -------------------------------------------------------------- view

  /** Display data for the instruction box (no drawing decisions in the renderer). */
  view(session) {
    const step = this.step;
    let progress = '';
    if (step.id === 'move') progress = `${Math.min(this.tiles, MOVE_TILES)}/${MOVE_TILES} tiles`;
    if (step.id === 'free') progress = `${session.mail.deliveredCount}/${session.mail.letters.length} delivered`;

    let text = step.text;
    if (step.id === 'trip' && this.result && this.completing) {
      const r = this.result;
      text = `Trip efficiency ${Math.round(r.efficiency * 100)}% (${r.actual} steps, best ${r.optimal})`
        + (r.bonus ? ` · ${r.label} +${r.bonus}` : ' · try a shorter order next time');
    }
    return {
      number: this.index + 1,
      total: STEPS.length,
      title: step.title,
      text,
      progress,
      done: this.completing,
      timerPaused: this.pausesTimer,
    };
  }
}

// ====================================================================
// Drawing
// ====================================================================

const BOX_W = 560, BOX_H = 64;

/** Instruction box, bottom-centre over the tree border. */
export function drawTutorialBox(ctx, view) {
  const x = (CANVAS_W - BOX_W) / 2, y = CANVAS_H - BOX_H - 8;
  ctx.save();
  ctx.fillStyle = view.done ? 'rgba(22, 60, 34, 0.92)' : 'rgba(20, 16, 12, 0.88)';
  roundRect(ctx, x, y, BOX_W, BOX_H, 12);
  ctx.fill();
  ctx.strokeStyle = view.done ? '#5fd17d' : 'rgba(255, 213, 74, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Step badge (✓ when done)
  circle(ctx, x + 32, y + BOX_H / 2, 18, view.done ? '#2e9e4f' : '#ffd54a');
  ctx.fillStyle = view.done ? '#ffffff' : '#2b2010';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText(view.done ? '✓' : String(view.number), x + 32, y + BOX_H / 2 + 1);

  // Title + text
  ctx.textAlign = 'left';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillStyle = '#fff6e0';
  ctx.fillText(view.title, x + 62, y + 22, BOX_W - 170);
  ctx.font = '500 12.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 246, 224, 0.85)';
  ctx.fillText(view.text, x + 62, y + 44, BOX_W - 170);

  // Right side: step counter, progress, paused-timer note
  ctx.textAlign = 'right';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 246, 224, 0.6)';
  ctx.fillText(`STEP ${view.number}/${view.total}`, x + BOX_W - 14, y + 16);
  if (view.progress) {
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffd54a';
    ctx.fillText(view.progress, x + BOX_W - 14, y + 32);
  }
  if (view.timerPaused) {
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(160, 220, 255, 0.85)';
    ctx.fillText('⏸ timer paused', x + BOX_W - 14, y + (view.progress ? 46 : 32));
  }
  ctx.restore();
}
