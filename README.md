# Sandcastle Defender

An arcade game in the style of 1994: build a sandcastle on the beach, then defend it from crabs, seagulls, kids, dogs and the rising tide.

Open `index.html` in a browser. It needs no build step and no server, and it runs from `file://`. Everything is drawn with vanilla JavaScript on an HTML5 canvas, and all sound and music are synthesised live with the Web Audio API.

## 3D edition
Open `3d/index.html` for the same game in 3D, rendered with [three.js](https://threejs.org/). It also needs no build step and runs from `file://`; three.js (r149, MIT licensed) is vendored in `3d/vendor/`.

The 3D edition runs the original simulation unchanged. It loads the same `js/` files for the tide, castle, enemies, events, audio and autopilot, and swaps only the renderer. The beach, sea, castle and creatures are low-poly models built from primitives in code, with real-time shadows. The rising tide and each surge reshape the 3D waterline, and big waves rise as a cresting wall of water. The pixel-art HUD, banners and menus are drawn on a transparent overlay, and build tooltips and floating score text are projected onto the 3D scene.

Extra 3D controls:

| Key | Action |
| --- | --- |
| C | Cycle camera: follow, overview, close-up (CAM button on touch devices) |
| Mouse wheel / + / - | Zoom |

Structures between the camera and the builder turn see-through so you never lose sight of yourself.

3D code (`3d/js/`): `models.js` low-poly meshes · `view.js` scene, sea and tide, castle, creatures, particles and camera · `hud.js` world-anchored prompts and texts · `main.js` subclasses the original `Game` and replaces its `render()`.

## Controls
| Key | Action |
| --- | --- |
| Arrows / WASD | Move |
| SPACE (hold) | Dig sand at dunes, fill the bucket in the sea or a tide pool, repair, dig up treasure. Tap to bonk crabs and shoo pests |
| E | Build or upgrade the plot you face, raise or lower the drawbridge, fill a moat, place a trap |
| SHIFT | Sprint |
| Q | Choose trap type (stage 3+) |
| P / ESC | Pause |
| M | Mute (or click the speaker icon) |
| B | Autopilot on/off (from the title screen it starts a demo game) |

On touch devices, on-screen controls appear, including an AUTO button.

## Frantic extras
- **Brace:** hold SPACE beside a structure as a wave rolls in and it, plus its direct neighbours, takes half the wave's damage. Between waves the same held SPACE repairs.
- **Combos:** defeats within 2.2 seconds of each other chain into a score multiplier, up to x8.
- **Wave crabs:** crabs tumble out of the surf on each wave (never inside the walls). From tide 4, a big wave brings a giant crab.
- **Burrowing crabs** (tide 4+, or in crab armies): sandy crabs that tunnel under the walls and pop up beside the keep. Cannons and traps can't touch them underground, but your spade can bonk them out.
- **Bombing runs** (tide 3+ as an event, tide 4+ at random): a red warning strip, then a V of five gulls sweeps across dropping on everything below. Swat the red-capped leader to scatter the whole flock.

## Autopilot
`js/bot.js` plays the game through the same virtual keys a person uses, with no shortcuts. It finds its way around the castle on a tile grid. Several times a second it picks a job by priority: get a stolen bucket back, bonk threats, make emergency repairs, collect power-ups and treasure, make routine repairs, then build or upgrade nearby plots (gathering sand, water and other materials first), place traps, and hunt crabs. During high tide it braces the most battered front-line structure, and it intercepts bombing-run leaders. Pressing B, an arrow key, SPACE or E hands control back to you. On autopilot, the tide score summary and the game-over screen continue by themselves, so it works as an arcade attract mode. In test runs it typically survives 3 to 5 tides and builds castles of size 50 to 75.

## Code layout (`js/`)
`game.js` engine, states and spawning · `player.js` · `castle.js` construction, damage, cannons, crab flow-field pathfinding · `tide.js` tide and wave system · `enemies.js` crabs, gulls, kids, dogs, ball · `defense.js` traps, shots · `items.js` pickups and power-ups · `events.js` special events · `world.js` beach and weather · `ui.js` HUD and screens · `audio.js` synth SFX and music · `fx.js` particles · `font.js` pixel font · `sprites.js` pixel art · `input.js` · `bot.js` autopilot
