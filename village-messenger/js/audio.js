// audio.js — tiny synthesized sound effects (WebAudio, no asset files).
// The AudioContext is created lazily on the first sound, after a key press,
// to satisfy browser autoplay rules.

let ctx = null;
let muted = false;

function audio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, duration, { type = 'square', volume = 0.05, slideTo = null, delay = 0 } = {}) {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const sfx = {
  step: () => tone(180 + Math.random() * 40, 0.04, { type: 'triangle', volume: 0.025 }),
  mud: () => tone(90, 0.08, { type: 'sawtooth', volume: 0.02 }),
  pickup: () => tone(520, 0.08, { type: 'square', volume: 0.04, slideTo: 780 }),
  drop: () => tone(520, 0.08, { type: 'square', volume: 0.035, slideTo: 340 }),
  deliver: () => { tone(660, 0.1, { volume: 0.05 }); tone(990, 0.16, { volume: 0.05, delay: 0.09 }); },
  wrong: () => tone(160, 0.16, { type: 'sawtooth', volume: 0.04 }),
  bite: () => { tone(220, 0.12, { type: 'sawtooth', volume: 0.07, slideTo: 90 }); tone(300, 0.1, { type: 'square', volume: 0.05, delay: 0.12, slideTo: 120 }); },
  complete: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, { volume: 0.05, delay: i * 0.1 })),
  fail: () => [392, 330, 262].forEach((f, i) => tone(f, 0.22, { type: 'triangle', volume: 0.06, delay: i * 0.14 })),
  perfect: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.12, { type: 'triangle', volume: 0.05, delay: 0.15 + i * 0.07 })),
  good: () => [659, 880].forEach((f, i) => tone(f, 0.12, { type: 'triangle', volume: 0.045, delay: 0.15 + i * 0.08 })),
  tick: () => tone(1200, 0.03, { type: 'square', volume: 0.02 }),
};

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }
