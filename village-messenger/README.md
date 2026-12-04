# Village Messenger (G0140)

Single-screen top-down delivery game. Pick up letters at the Post Office, deliver each to its house, return to the office, and get graded on **route efficiency = Par ÷ your steps**.

## Run

ES modules need an HTTP server (opening `index.html` via `file://` won't work):

```
python -m http.server 8000      # then open http://localhost:8000
# or: npx serve .
```

## Controls

| Key | Action |
| --- | --- |
| WASD / Arrows | Move (smooth, 8-way; slides along walls) |
| 1–9 | At the Post Office: pick / put back a specific letter |
| E / Space | At the Post Office door: pick up letters from the queue. At a house door: deliver (wrong door = +3 s) |
| Enter | Confirm (menus) |
| Esc | Back / pause |
| Shift (hold) | Planning view: dims the map, numbers target houses, shows straight-line distances. The timer keeps running |
| P / Esc | Pause |
| R | Restart level |
| M | Mute |
| F3 | Debug overlay (FPS, frame time, state) |
| F4 | Route overlay: Par path + best order for your satchel |

## Rules

- **Step** = your centre entering a new tile (counted by `Player.stepsTaken`). Mud costs 2 steps. Cutting a corner diagonally counts the tile you cut through, so Par can never be beaten.
- **Par** = true optimal route: Dijkstra distances + an exact solver over every way to split letters into trips (bag capacity) and order each trip. Walking the optimal route gives exactly Par.
- **L1 Morning Round** (guided tutorial): Post Office in the centre, 5 houses, a river with one bridge, tree groves forcing detours. 6 letters, satchel of 3, 120 s timer, no hazards. Instruction boxes advance as you complete each step: (1) move 5 tiles (warm-up, not counted), (2) press E at the Post Office for one letter, (3) deliver it to the glowing house, (4) carry 3 letters and plan the shortest order (trip efficiency shown), (5) free play. The timer is paused during steps 1–3. Par follows the same structure (1 letter, then 3, then the rest).
- **Tiles** (level grids in `js/levels/`): 0 grass · 1 road (1.2x speed) · 2 tree/wall · 3 water · 4 bridge · 5 house · 6 house door (delivery) · 7 post office · 8 office door (pickup) · 9 mud (0.5x speed, 2 steps).
- **L2 Storm Season** (hard): 6 letters (one urgent, first in the queue), satchel holds 3 (Par 96), river with 2 bridges, 3 lives, 80 s limit, Par hidden until the end. Hazards: 3 dogs that chase you within 4 tiles, a fast cart on the south road, mud patches, and barricades on both bridges that swap every 8 s (one bridge is always open).
- **Letters**: each level defines a queue; E takes letters front-first up to the satchel size (default 3). Envelopes are coloured like their house, and carried letters light up a matching ring on that house's door.
- **Delivery**: stand on a house door and press E with a letter for it: +100 points, a ✔ appears above the door once all its letters are in. The level ends on the **last delivery** (Par therefore ends at the last door too). Final score = deliveries + route bonuses + 1000 × efficiency + time-left bonus (+10 per second) − 50 per bite.
- **Trips**: a trip runs from a pickup until the satchel is empty on the last trip, or until you are back at the Post Office (walking back is part of a multi-trip route). Trip efficiency = best route for the letters you delivered (`bestRouteLength`) ÷ your steps: ≥ 95% → **PERFECT ROUTE +150**, ≥ 80% → **GOOD ROUTE +75**. The HUD shows the running average ("Avg route").
- **HUD**: a semi-transparent bar drawn on the canvas shows level, score, timer (mm:ss; red and pulsing under 15 s), lives, satchel envelopes, deliveries, average route efficiency and steps (/ Par on L1). `buildHudView()` turns game state into display values; `drawTopBar()` only draws them.
- **Popups**: rising, fading texts for score gains (+100, +150), PERFECT / GOOD ROUTE, "−3s Wrong House" and bite penalties.
- **Planning helpers** (information, not answers): a bobbing envelope in the letter's colour floats above every door you carry mail for; hold Shift for the planning view; Level 1 draws the optimal path for the **first trip** faintly as a teaching aid (it disappears once that trip ends).
- **Hazards** (`js/hazards.js`): all share a `Hazard` base class and collide with the player as AABBs. *Dog*: patrols, chases within 4 tiles (direct pursuit with wall collision), walks back to its route with A* when you get away. *Cart*: shuttles along a road lane at high speed; contact costs a life. *MudPatch*: built from tile-9 areas, slows you to half speed and costs 2 steps per tile. *RoadBlock*: a bridge barricade that toggles every 8 s, blocking the tile; the live distance table is rebuilt on each toggle, while Par and trip scoring use the all-open table, so waiting costs time but never steps.
- **End screens**: *Level complete* lists deliveries, route bonuses, average trip efficiency, steps vs Par, the time-left bonus and the level/run totals ("Press ENTER for Level 2"). *Game over* (timer hits 0 or no lives left) shows the reason and final score ("Press R to restart"). *Victory* shows the run's total score and a 1–3 star rating (75% route efficiency + 25% time left, averaged over the levels; "Press R to play again").
- **Restart** (R or the Restart button) rebuilds the current level from scratch; after game over or victory it starts a new run from Level 1.
- **High score**: the best run score is saved in `localStorage` (guarded with try/catch) and shown on the title, game over and victory screens.
- Grades: S = 100%, A ≥ 90%, B ≥ 80%, C ≥ 65%, else D. The results screen overlays your route on the optimal one.

## Project structure

```
index.html            canvas (960x640), HUD bar, Restart button, loads js/main.js
css/style.css         dark page, bordered pixel-friendly canvas, HUD/overlay styles
js/main.js            grabs canvas, draws "Village Messenger" placeholder, boots the loop
js/config.js          CANVAS_W/H, TILE, COLS, ROWS, COLORS, PLAYER_SPEED, TIMERS, grades
js/game.js            state machine, level sessions, rules, render order (exports LEVELS)
js/input.js           keyboard state + direction stack
js/map.js             TileMap: terrain, collision, step costs, doorsteps
js/player.js          grid movement with tweening
js/letters.js         MailBag (letter states, capacity)
js/pathfinding.js     Dijkstra + optimal multi-trip route solver (Par)
js/hud.js             DOM HUD, overlays, Post Office panel, Restart button wiring
js/hazards.js         Hazard base class: Dog, Cart, MudPatch, RoadBlock
js/trips.js           per-trip route efficiency + PERFECT/GOOD bonuses
js/planning.js        target envelopes, Shift planning view, L1 first-trip guide
js/tutorial.js        Level 1 step-by-step instruction boxes
js/levels/level1.js   "Morning Round" data (tutorial)
js/levels/level2.js   "Storm Season" data (hard)
js/audio.js           synthesized WebAudio effects
js/effects.js         toasts, particle bursts, screen shake
js/renderer.js        canvas-shape sprites, pre-rendered static layer   (support)
js/scoring.js         efficiency, grade, score                         (support)
js/storage.js         progress/best scores in guarded localStorage     (support)
```
