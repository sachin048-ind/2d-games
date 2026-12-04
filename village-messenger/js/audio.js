// audio.js — every sound is synthesised with the Web Audio API (no files).
//
//   step      footstep tick          bark      dog bark (when a dog starts chasing)
//   mud       squelchy step          hit       hit thud
//   pickup    pickup chime           warning   timer warning beep (last 10 s)
//   drop      letter put back        complete  level complete fanfare
//   deliver   delivery jingle        fail      game over
//   wrong     wrong-door buzz        perfect / good   trip bonus chimes
//
// Autoplay rules: no AudioContext exists until the player's first key press
// or click (unlockAudio). Before that every sound is silently skipped.
// M toggles mute (handled by the game; see setMuted).

let ctx = null;          // AudioContext, created on first user input
let master = null;       // master gain (everything goes through it)
let noiseBuffer = null;  // 1 s of white noise, reused by bark/thud/buzz
let unlocked = false;
let muted = false;

const MASTER_VOLUME = 0.9;

// ------------------------------------------------------------ lifecycle

/** Creates/resumes the AudioContext. Must run inside a user-input handler. */
function unlock() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return; // no Web Audio support: stay silent
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_VOLUME;
    master.connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  unlocked = true;
}

/** Arms audio to start on the first key press / click / touch (call once at boot). */
export function initAudioUnlock(target = window) {
  const events = ['keydown', 'pointerdown', 'touchstart'];
  const handler = () => {
    unlock();
    if (unlocked) events.forEach((e) => target.removeEventListener(e, handler, true));
  };
  events.forEach((e) => target.addEventListener(e, handler, true));
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.02);
}
export function isMuted() { return muted; }

/** True when a sound would actually be heard. */
const ready = () => unlocked && ctx && !muted;

// ----------------------------------------------------------- primitives

/** Envelope: quick attack, exponential decay to silence. */
function envelope(gainNode, t0, volume, attack, duration) {
  gainNode.gain.setValueAtTime(0.0001, t0);
  gainNode.gain.exponentialRampToValueAtTime(volume, t0 + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
}

/** One oscillator note, optionally sliding in pitch. */
function tone(freq, duration, { type = 'square', volume = 0.05, slideTo = null, delay = 0, attack = 0.005 } = {}) {
  if (!ready()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  envelope(gain, t0, volume, attack, duration);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** Filtered noise burst (barks, thuds, buzz texture, footsteps). */
function noise(duration, { type = 'bandpass', freq = 1000, q = 1, volume = 0.1, delay = 0, slideTo = null } = {}) {
  if (!ready()) return;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
  if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  filter.Q.value = q;
  const gain = ctx.createGain();
  envelope(gain, t0, volume, 0.004, duration);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + duration + 0.05);
}

// --------------------------------------------------------------- sounds

/** One short "woof": a noisy formant plus a falling square-wave voice. */
function woof(delay) {
  noise(0.13, { type: 'bandpass', freq: 900, q: 3, volume: 0.22, delay, slideTo: 450 });
  tone(420, 0.12, { type: 'square', volume: 0.06, delay, slideTo: 230, attack: 0.01 });
  tone(210, 0.12, { type: 'sawtooth', volume: 0.04, delay, slideTo: 140, attack: 0.01 });
}

export const sfx = {
  // Footstep tick: a tiny high click plus a soft low tap.
  step: () => {
    noise(0.025, { type: 'highpass', freq: 3000, volume: 0.035 });
    tone(140 + Math.random() * 30, 0.04, { type: 'triangle', volume: 0.03 });
  },
  mud: () => noise(0.12, { type: 'lowpass', freq: 500, volume: 0.09, slideTo: 200 }),

  // Pickup chime: two bell-like sine notes going up.
  pickup: () => {
    tone(880, 0.25, { type: 'sine', volume: 0.07 });
    tone(1320, 0.3, { type: 'sine', volume: 0.05, delay: 0.07 });
  },
  drop: () => tone(520, 0.1, { type: 'triangle', volume: 0.045, slideTo: 330 }),

  // Delivery jingle: a quick major arpeggio with a sparkle on top.
  deliver: () => {
    [659, 831, 988, 1319].forEach((f, i) => tone(f, 0.16, { type: 'triangle', volume: 0.06, delay: i * 0.06 }));
    tone(2637, 0.2, { type: 'sine', volume: 0.025, delay: 0.24 });
  },

  // Wrong-door buzz: two detuned low sawtooths, slightly gritty.
  wrong: () => {
    tone(110, 0.28, { type: 'sawtooth', volume: 0.06 });
    tone(116, 0.28, { type: 'sawtooth', volume: 0.05 });
    noise(0.28, { type: 'lowpass', freq: 600, volume: 0.03 });
  },

  // Dog bark: "woof-woof".
  bark: () => { woof(0); woof(0.18); },

  // Hit thud: a deep falling sine with a muffled noise punch.
  hit: () => {
    tone(150, 0.3, { type: 'sine', volume: 0.22, slideTo: 45, attack: 0.003 });
    noise(0.12, { type: 'lowpass', freq: 400, volume: 0.25, slideTo: 120 });
  },

  // Timer warning beep (called once per second in the last 10 s).
  warning: () => tone(1046, 0.09, { type: 'square', volume: 0.04 }),

  // Level complete fanfare: rising arpeggio, then a held major chord.
  complete: () => {
    [523, 659, 784].forEach((f, i) => tone(f, 0.16, { type: 'square', volume: 0.045, delay: i * 0.11 }));
    [523, 659, 784, 1047].forEach((f) => tone(f, 0.7, { type: 'triangle', volume: 0.05, delay: 0.36, attack: 0.02 }));
    tone(1568, 0.5, { type: 'sine', volume: 0.025, delay: 0.5 });
  },
  fail: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, { type: 'triangle', volume: 0.06, delay: i * 0.16 })),

  perfect: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.14, { type: 'triangle', volume: 0.05, delay: 0.15 + i * 0.07 })),
  good: () => [659, 880].forEach((f, i) => tone(f, 0.14, { type: 'triangle', volume: 0.045, delay: 0.15 + i * 0.08 })),
};
