# Sandcastle Defender

An arcade game in the style of 1994: build a sandcastle on the beach, then defend it from crabs, seagulls, pelicans, kids, dogs and the rising tide.

Open `index.html` in a browser. It needs no build step and no server, and it runs from `file://`. Everything is drawn with vanilla JavaScript on an HTML5 canvas, and all sound and music are synthesised live with the Web Audio API.

## 3D edition
Open `3d/index.html` for the same game in 3D, rendered with [three.js](https://threejs.org/). It also needs no build step and runs from `file://`; three.js (r149, MIT licensed) is vendored in `3d/vendor/`, together with two particle libraries: [three.quarks](https://github.com/Alchemist0823/three.quarks) 0.9.0 (an older release that works with r149; newer ones need three.js r153 or later) and [three-nebula](https://github.com/creativelifeform/three-nebula) 13.3.0, both MIT licensed.

The 3D edition runs the original simulation unchanged. It loads the same `js/` files for the tide, castle, enemies, events, audio and autopilot, and swaps only the renderer. The beach, sea, castle and creatures are low-poly models built from primitives in code, with real-time shadows. The rising tide and each surge reshape the 3D waterline, and big waves rise as a cresting wall of water. The pixel-art HUD, banners and menus are drawn on a transparent overlay, and build tooltips and floating score text are projected onto the 3D scene.

Extra 3D controls:

| Key | Action |
| --- | --- |
| C | Cycle camera: follow, overview, close-up (CAM button on touch devices) |
| Mouse wheel / + / - | Zoom |

Structures between the camera and the builder turn see-through so you never lose sight of yourself.

Particle effects in 3D:

- **three.quarks** draws the water. It makes splashes wherever the game splashes, throws spray along the waterline as each surge runs in, and throws a wall of spray off the crest of a big wave.
- **three-nebula** draws the sand. It makes soft sand puffs where crabs nibble and things get dug or trampled, and small tumbling sand blocks that bounce on the beach when part of the castle breaks.
- If either library fails to load, its effects fall back to the plain particle points.

3D code (`3d/js/`): `models.js` low-poly meshes · `effects.js` three.quarks and three-nebula particle effects · `view.js` scene, sea and tide, castle, creatures, particles and camera · `hud.js` world-anchored prompts and texts · `main.js` subclasses the original `Game` and replaces its `render()`.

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

## Autopilot
`js/bot.js` plays the game through the same virtual keys a person uses, with no shortcuts. It finds its way around the castle on a tile grid. Several times a second it picks a job by priority: get a stolen bucket back, bonk threats, make emergency repairs, collect power-ups and treasure, make routine repairs, then build or upgrade nearby plots (gathering sand, water and other materials first), place traps, and hunt crabs. Pressing B, an arrow key, SPACE or E hands control back to you. On autopilot, the tide score summary and the game-over screen continue by themselves, so it works as an arcade attract mode. In test runs it typically survives 3 to 7 tides and builds castles of size 50 to 100.

## Harder threats
- **Burrowing crab** (from tide 3, and in crab armies from tide 4). It tunnels under walls and moats as a moving hump of sand and surfaces in the courtyard right beside the keep. You can't bonk it while it's underground, but a sand trap catches it and a shell mine blasts it out. Once it's climbing out it is vulnerable, and it takes two bonks.
- **Pelican** (from tide 3). A big, slow bird that takes two bonks. It scoops up half your water, a whole pickup or a castle decoration. Turrets and the scarecrow don't scare it. It flies off slowly with its loot, so you can chase it and bonk it to make it drop what it took.
- **Rogue wave set** (event, from tide 2). Several surges arrive back to back with no break between them, so there's no time to repair.
- **Rip current** (event, from tide 2). Red flags appear on the sand in front of the castle. A few seconds later the surf between them runs much further up the beach and hits about twice as hard.
- **Tide curses.** After each tide's score summary you can take one of two random curses for the next tide, or none. Survive the tide to earn the curse's bonus, which grows with the tide number. The curses are: crabs 30% faster, 50% more crabs, castle takes 25% more damage, no repairs at high tide, gulls dive twice as often, the bucket holds half the water, the tide rushes in faster, and no power-ups. Use the arrow keys and SPACE to choose, or tap a card. The active curse shows at the top right.
- **AI director** (`js/director.js`). Instead of spawning only on fixed timers, a director watches how much trouble you're in: the keep's health and the castle's condition, crabs near the keep, recent damage, kids, dogs and big waves. It paces the beach in a loop. Spawn rates **build** while you cope, the pressure is held at a **peak** for a few seconds once things get hot, and then it **relaxes** until you've recovered. If you stay comfortable for too long, it sends a surprise: a crab squad from one side, a gull pack, a pelican or burrowing crabs.

## Creature AI
Crabs, seagulls and dogs steer with [Yuka](https://mugen87.github.io/yuka/), a game AI library (v0.7.8, MIT licensed, vendored in `js/vendor/`). `js/ai.js` connects the game to it: each steering creature owns a Yuka vehicle, and the flat beach maps to Yuka's x/z plane.

- **Crabs** still follow the castle's flow field to pick each next tile. Yuka then steers them there with separation, so a crowd spreads out along a wall instead of piling onto one spot, and they curve between tiles rather than turning on a grid. Separation never pushes a crab through a wall or onto a rock.
- **Seagulls** flock with other gulls flying the same way (separation, alignment, cohesion and a little wander). A gull diving for your materials uses pursuit, so it aims where you are running, not where you were.
- **Dogs**: the helper dog pursues crabs. The bucket thief pursues you to cut you off, then evades you while it runs off with the bucket.

Kids, digger dogs and runner dogs move as before. If Yuka fails to load, every creature falls back to its original movement.

## Physics
Falling castle pieces and defeated crabs are simulated with [Matter.js](https://brm.io/matter-js/) 0.20.0 (MIT licensed, vendored in `js/vendor/`), in both editions. `js/physics.js` runs a top-down physics world on the beach with no gravity:

- Every built wall, tower and raised gate is a static body.
- When a structure collapses it breaks into sand chunks. They fly out, knock into each other and bounce off the walls still standing, then crumble away after a few seconds. Chunks fly over walls while airborne, which needs a height that Matter.js doesn't model, so each chunk keeps its own simple height.
- The incoming sea washes chunks inland and dissolves them, and the builder can kick them out of the way.
- A defeated crab is thrown as a spinning body that ricochets off walls and chunks.
- When the keep falls, it bursts into a big pile of chunks before the final wave.

The physics is visual only: chunks never block or damage anything, so the game plays the same. If Matter.js fails to load, collapses and crab deaths look as they did before.

## Code layout (`js/`)
`game.js` engine, states and spawning · `player.js` · `castle.js` construction, damage, cannons, crab flow-field pathfinding · `tide.js` tide and wave system · `enemies.js` crabs, gulls, kids, dogs, ball · `ai.js` Yuka steering bridge · `physics.js` Matter.js chunks and tumbling crabs · `defense.js` traps, shots · `items.js` pickups and power-ups · `events.js` special events · `director.js` AI director and tide curses · `world.js` beach and weather · `ui.js` HUD and screens · `audio.js` synth SFX and music · `fx.js` particles · `font.js` pixel font · `sprites.js` pixel art · `input.js` · `bot.js` autopilot
