// input.js — Input manager: maps physical keys to named ACTIONS.
//
// The game never checks key codes directly; it asks about actions:
//   isDown('up')         — is any key bound to the action held right now?
//   wasPressed('pause')  — was it pressed since the last endFrame()?
//   endFrame()           — clear the per-frame "just pressed" state
//
// Non-keyboard sources (e.g. the HTML Restart button) inject actions with
// trigger() / bindButton(), so they flow through the same code path as keys.

/** Action -> key codes (KeyboardEvent.code, layout-independent). */
export const KEY_BINDINGS = Object.freeze({
  // Movement
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  // Core actions
  interact: ['KeyE', 'Space'],      // pickup at the Post Office / deliver at a doorstep
  pause: ['KeyP'],
  restart: ['KeyR'],
  confirm: ['Enter', 'NumpadEnter'],
  // Extras
  back: ['Escape'],                 // close / pause / back to menu
  quit: ['KeyQ'],                   // quit to menu from the pause screen
  plan: ['ShiftLeft', 'ShiftRight'], // hold: planning view
  mute: ['KeyM'],
  debug: ['F3'],                    // FPS overlay
  debugPath: ['F4'],                // optimal-path overlay
  debugPanel: ['F2'],               // tuning panel
  // Letter slots at the Post Office counter
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [`slot${i + 1}`, [`Digit${i + 1}`, `Numpad${i + 1}`]]),
  ),
});

export const MOVE_ACTIONS = ['up', 'down', 'left', 'right'];

// Keys whose browser default must be suppressed:
// arrows/space scroll the page, F3 opens "find next", F4 can focus the address bar.
const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F2', 'F3', 'F4']);

/** Typing in a form field (e.g. the F2 tuning panel) must not steer the game. */
const isFormField = (el) => !!el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);

export class Input {
  constructor(target = window) {
    // Reverse lookup: key code -> actions bound to it.
    this.codeToActions = new Map();
    for (const [action, codes] of Object.entries(KEY_BINDINGS)) {
      for (const code of codes) {
        if (!this.codeToActions.has(code)) this.codeToActions.set(code, []);
        this.codeToActions.get(code).push(action);
      }
    }

    this.heldCodes = new Set();   // physical keys currently down
    this.pressed = new Set();     // actions pressed this frame
    this.moveStack = [];          // movement actions in press order (latest wins)

    target.addEventListener('keydown', (e) => this.onKeyDown(e));
    target.addEventListener('keyup', (e) => this.onKeyUp(e));
    // Keys released while the window is unfocused would otherwise stay "stuck".
    target.addEventListener('blur', () => this.clear());
  }

  onKeyDown(e) {
    if (isFormField(e.target) && e.code !== 'F2') return; // let sliders / number boxes work
    if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
    const actions = this.codeToActions.get(e.code);
    if (!actions) return;
    this.heldCodes.add(e.code);
    if (e.repeat) return; // OS auto-repeat is not a new press
    for (const action of actions) {
      this.pressed.add(action);
      if (MOVE_ACTIONS.includes(action)) {
        this.moveStack = this.moveStack.filter((a) => a !== action);
        this.moveStack.push(action);
      }
    }
  }

  onKeyUp(e) {
    this.heldCodes.delete(e.code);
    // Drop a movement action only once none of its keys are held.
    this.moveStack = this.moveStack.filter((a) => this.isDown(a));
  }

  // ------------------------------------------------------------- queries

  /** True while any key bound to the action is held. */
  isDown(action) {
    return (KEY_BINDINGS[action] ?? []).some((code) => this.heldCodes.has(code));
  }

  /** True if any of the given actions was pressed this frame. */
  wasPressed(...actions) {
    return actions.some((a) => this.pressed.has(a));
  }

  /** Most recently pressed movement action still held ('up'… or null). */
  direction() {
    return this.moveStack[this.moveStack.length - 1] ?? null;
  }

  /** 1–9 if a letter-slot action was pressed this frame, else 0. */
  slotPressed() {
    for (let n = 1; n <= 9; n++) if (this.pressed.has(`slot${n}`)) return n;
    return 0;
  }

  // ------------------------------------------------------ virtual input

  /** Injects an action as if its key was pressed this frame. */
  trigger(action) { this.pressed.add(action); }

  /** Makes a DOM button fire an action (e.g. the Restart button). */
  bindButton(element, action) {
    if (!element) return;
    element.addEventListener('click', () => {
      element.blur(); // keep Space/Enter from re-clicking it later
      this.trigger(action);
    });
  }

  // -------------------------------------------------------------- frame

  /** Call once at the end of every update. */
  endFrame() { this.pressed.clear(); }

  clear() {
    this.heldCodes.clear();
    this.pressed.clear();
    this.moveStack = [];
  }
}
