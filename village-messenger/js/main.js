// main.js — entry point.
// 1. Grabs the canvas/context and draws a "Village Messenger" placeholder
//    frame, so a blank canvas immediately tells you setup is broken.
// 2. Creates the Game and starts its requestAnimationFrame loop.

import { CANVAS_W, CANVAS_H, COLORS } from './config.js';
import { Game } from './game.js';
import { initAudioUnlock } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

/** Setup check: stays visible if the game fails to start. */
function drawPlaceholder() {
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = COLORS.placeholderInk;
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Village Messenger', CANVAS_W / 2, CANVAS_H / 2 - 12);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Loading…', CANVAS_W / 2, CANVAS_H / 2 + 32);
}
drawPlaceholder();

// Sound starts only after the player's first key press / click (autoplay rules).
initAudioUnlock();

const game = new Game(canvas);
game.start();

// Pause automatically when the player switches tabs or windows.
document.addEventListener('visibilitychange', () => { if (document.hidden) game.autoPause(); });
window.addEventListener('blur', () => game.autoPause());
