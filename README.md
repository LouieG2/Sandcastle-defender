# Sandcastle Defender

An arcade game in the style of 1994: build a sandcastle on the beach, then defend it from crabs, seagulls, kids, dogs and the rising tide.

Open `index.html` in a browser. It needs no build step and no server, and it runs from `file://`. Everything is drawn with vanilla JavaScript on an HTML5 canvas, and all sound and music are synthesised live with the Web Audio API.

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

On touch devices, on-screen controls appear.

## Code layout (`js/`)
`game.js` engine, states and spawning · `player.js` · `castle.js` construction, damage, cannons, crab flow-field pathfinding · `tide.js` tide and wave system · `enemies.js` crabs, gulls, kids, dogs, ball · `defense.js` traps, shots · `items.js` pickups and power-ups · `events.js` special events · `world.js` beach and weather · `ui.js` HUD and screens · `audio.js` synth SFX and music · `fx.js` particles · `font.js` pixel font · `sprites.js` pixel art · `input.js`
