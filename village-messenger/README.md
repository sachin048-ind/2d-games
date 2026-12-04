# Village Messenger (G0140)

A single-screen, top-down delivery game about **route planning**. Pick up letters at the Post Office, deliver each one to the right house, and get scored on how close your route was to the shortest possible one.

Built with **HTML5 Canvas and vanilla JavaScript (ES modules)**. No frameworks, no game engine, no image or sound files: every sprite is drawn with canvas shapes and every sound is synthesised with the Web Audio API.

## How to run

The game uses ES modules, so it must be served over HTTP. Opening `index.html` straight from disk (`file://`) will not load the scripts.

From the `village-messenger` folder:

```
npx serve .
```

then open the address it prints (usually http://localhost:3000). Any static server works, for example:

```
python -m http.server 8000      # then open http://localhost:8000
```

Sound starts after your first key press or click (browser autoplay rules).

## Controls

| Key | Action |
| --- | --- |
| WASD / Arrow keys | Move (smooth, 8 directions; you slide along walls) |
| E / Space | At the Post Office door: pick up letters. At a house door: deliver |
| 1–9 | At the Post Office: pick or put back a specific letter (from step 4 of the tutorial) |
| Shift (hold) | Planning view: dims the map, numbers your target houses and shows straight-line distances. **The timer keeps running** |
| Enter | Confirm / continue |
| P or Esc | Pause / resume |
| R or the Restart button | Restart the level (after game over or victory: a new run from Level 1) |
| M or the Sound button | Mute / unmute |
| F2 / F3 / F4 | Debug: tuning panel / FPS overlay / optimal-route overlay |

The game also pauses automatically when you switch tabs or the window loses focus.

## Rules

- **Pick up** at the Post Office door with E. Letters come off a queue (urgent letters first); your satchel holds **3**.
- **Deliver** by standing on a house's doorstep and pressing E. Each letter's colour matches its house roof; a coloured ring and a bobbing envelope mark every door you carry mail for. Pressing E at a house with no letter for it costs **3 seconds**.
- A **step** is your position entering a new tile. Mud costs **2 steps** per tile and halves your speed; roads are 20% faster but still 1 step.
- The level ends the moment the **last letter is delivered**.

### Level 1: Morning Round (guided tutorial)

6 letters, 65 s, no hazards. Instruction boxes advance as you complete each step:

1. Move 5 tiles (warm-up, not counted as steps)
2. Press E at the Post Office: you get one letter
3. Deliver it to the glowing house
4. Carry 3 letters and plan the shortest order (your trip efficiency is shown)
5. Free play: deliver the rest before time runs out

The timer is paused during steps 1–3, and the optimal path for the first trip is drawn faintly as a teaching aid.

### Level 2: Storm Season

10 letters, 7 houses, 56 s, 3 lives. Designed so **the shortest route is usually the most dangerous one**:

- Hedges line both main roads, and a fast **cart** runs each road.
- The **centre bridge** is the short way south, but a **barricade** closes it every 8 s and a **dog** guards its exit. The west bridge is safe but longer.
- **Mud fields** look like shortcuts but cost 2 steps per tile.
- **Dogs** patrol, chase you within 4 tiles, and walk back to their route when you get away.

**Getting hit** (dog or cart): you lose a life, drop one random letter (it goes back to the Post Office), are knocked back one tile and blink invulnerable for 1.5 s. At 0 lives it's game over. A barricade that closes on you pushes you to the nearest free tile.

## Scoring

**Par** is the shortest possible number of steps to deliver every letter. It is computed exactly at level load: weighted Dijkstra / A* distances (mud = 2), then every way to split the letters into satchel-sized trips and every visiting order. Walking the optimal route scores exactly Par.

| Source | Points |
| --- | --- |
| Each delivered letter | +100 |
| Each trip at ≥ 95% efficiency (**PERFECT ROUTE**) | +150 |
| Each trip at ≥ 80% efficiency (**GOOD ROUTE**) | +75 |
| Route efficiency bonus | 1000 × (Par ÷ your steps) |
| Time left | +10 per second |
| **Safe Delivery** (Level 2, no lives lost) | +200 |
| Each hazard hit | −50 |

- **Trip efficiency**: a trip runs from a pickup until your satchel is empty on the last trip, until you are back at the Post Office, or until a hazard hits you. Efficiency = best possible route for the letters you delivered on that trip ÷ your steps (capped at 100%). The HUD shows your running average.
- **Grades** (Par ÷ steps): S = 100%, A ≥ 90%, B ≥ 80%, C ≥ 65%, D below.
- **Stars** (victory screen, 1–3): per level 75% route efficiency + 25% share of time left, averaged over the run; 3 stars from 0.85, 2 from 0.65.
- The **high score** (best run total) is saved in your browser's `localStorage`.

## File structure

```
village-messenger/
├── index.html              canvas, Restart/Sound buttons, controls footer
├── css/style.css           page layout, overlay screens, Post Office panel, F2 panel
├── js/
│   ├── main.js             entry point: placeholder frame, audio unlock, starts the Game
│   ├── config.js           all tuning numbers (speeds, timers, penalties, hazards, scoring), fonts, colours
│   ├── game.js             main loop, state machine (MENU … VICTORY), level sessions and rules
│   ├── input.js            action-based keyboard input (+ Restart button)
│   ├── map.js              TileMap from a 2D grid of tile codes 0–9; runtime tile blocking
│   ├── player.js           messenger: pixel movement, AABB collision, knockback, sprite
│   ├── letters.js          Letter + LetterManager (queue, satchel, pickup/deliver events)
│   ├── pathfinding.js      A*, Dijkstra, distance table, bestRouteLength, exact Par solver
│   ├── trips.js            per-trip efficiency and PERFECT / GOOD route bonuses
│   ├── hazards.js          Hazard base class: Dog, Cart, MudPatch, RoadBlock
│   ├── planning.js         target envelopes, Shift planning view, Level 1 first-trip guide
│   ├── tutorial.js         Level 1 step-by-step instruction boxes
│   ├── hud.js              canvas top bar (view model + drawing) and overlay screens
│   ├── renderer.js         tiles, buildings, water and route drawing (pre-rendered static layer)
│   ├── effects.js          particles, screen shake, popups, fade transitions
│   ├── audio.js            synthesised sound effects (Web Audio)
│   ├── scoring.js          level score, grades and star rating
│   ├── storage.js          progress and high score in localStorage (try/catch guarded)
│   ├── debugpanel.js       F2 live tuning panel
│   └── levels/
│       ├── level1.js       Morning Round (tutorial)
│       └── level2.js       Storm Season (hard)
└── tools/
    └── balance.js          derives the time limits from the real maps (run with Node)
```

**Tile codes** used in the level grids: 0 grass · 1 road · 2 tree/wall · 3 water · 4 bridge · 5 house · 6 house door · 7 post office · 8 post office door · 9 mud.

## Tuning and debugging

- Every gameplay number lives in `js/config.js`. Press **F2** in game to change them live with sliders; **Log JSON** prints the current values to paste back into `config.js`.
- `node tools/balance.js` (from this folder, Node 22+) checks the balance targets: a new player finishes Level 1 with about 25 s left, and Level 2 is only finishable at 75% route efficiency or better. It recommends time limits if the targets are missed.
- At every level end the browser console prints a run log: time left, efficiency, hits and a per-trip table.
- **F3** shows FPS, frame time and the current state; **F4** draws the Par route and the best order for your current satchel.
