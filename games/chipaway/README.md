# Chipaway

A calm 3D colour-matching puzzle. Each level is a voxel sculpture on a turntable. You send coloured blasters into a few slots, and they lob shots from above at matching cubes until the sculpture is gone.

It runs entirely offline and **collects nothing**: no analytics, ads, accounts, third-party code or network requests. Progress and settings stay in your browser's `localStorage`.

## Design

- **Core loop.** A level has 2–4 lanes of blasters. Tap the front blaster of a lane to send it to a free slot (3–5 per level). Every 85 ms, each active blaster fires once at a reachable cube of its colour. A blaster leaves its slot when its shots are used up. You win when every cube is cleared, and you're stuck when every slot holds a blaster with nothing to hit.
- **Reach rule.** Blasters lob from above, so a cube can only be hit when nothing sits on top of it. Every column is a stack, and the order you deploy colours in is the puzzle. Inner layers stay hidden until you dig down to them: the apple's cream flesh, the planet's core, the cake's sponge.
- **New ideas, introduced gradually.** Level 1 covers the basics. Ice cubes, which take two hits, arrive at level 9. Mystery blasters (`?`, colour hidden until they reach the front of their lane) arrive at level 15. A locked slot, which opens once one colour is fully cleared, arrives at level 20. Slots drop from 5 to 4 at level 6, and to 3 at level 25.
- **Difficulty curve.** `tools/build-levels.js` measures how often a player choosing lanes at random still wins. That goes from about 100% on level 1 to almost never on level 32. A solver proves every level can be won.
- **Feel.** Lobbed shots with trails, cubes that swell and pop into particles, ice that shatters, a shake when a colour is cleared, and confetti at the finish. Sound is synthesised live with Web Audio.
- **Accessibility.** Every colour also has its own shape (circle, triangle, star…), drawn on blasters and on cubes, so hue is never the only cue. There's a "Reduce motion" setting (it follows your system setting until you change it), keyboard controls, screen-reader labels, and 44 px touch targets.
- **Art direction.** Toy-like rounded cubes on a cork turntable, set in a deep cobalt workshop with a warm spotlight and one coral accent. The type is Fredoka. All art is original.
- **Undo.** You can undo your last deploy up to 3 times per attempt, including from the "Out of moves" screen.

## Run it

- **Quickest:** open `index.html` in a browser. Everything works from `file://` except installing as an app.
- **With offline install (PWA):** serve the folder over HTTP:

  ```bash
  node tools/serve.js
  ```

  Then open http://localhost:8080. Once the service worker installs, the game works with no connection, and browsers offer "Install app" / "Add to Home Screen".

No build step and no `npm install` needed. The tools below are plain Node (v18+).

## Controls

- Tap or click a lane's front blaster to deploy it. Drag the sculpture to turn it.
- Keys: `1`–`4` deploy from that lane, `U` undo, `R` restart, arrow keys turn the view, `Esc` closes dialogs.

## Add your own levels

Edit `js/custom-levels.js`. Your levels appear under **Your levels** in the level list and are always unlocked.

```js
{
  id: 'my-first-tower',          // unique; used to remember you cleared it
  name: 'Little tower',
  slots: 4,                      // active slots (default 5)
  locks: [{ slot: 3, colour: 'b' }],  // optional: slot 4 opens when all blue is gone (slots count from 0)
  lanes: [                       // columns of blasters, front first
    ['b4', 'r9'],                // colour letter + shots
    ['y6', '?b4'],               // "?" hides it until it reaches the front
  ],
  layers: [                      // bottom layer first
    ['rrr', 'rrr', 'rrr'],       // each layer: rows from back to front
    ['bbb', 'b.b', 'bbb'],       // each row: cubes from left to right, "." = empty
    ['.y.', 'yYy', '.y.'],       // UPPERCASE = ice cube (2 hits)
  ],
}
```

Colour letters: `r` red, `o` orange, `y` yellow, `g` green, `t` teal, `b` blue, `p` purple, `k` pink, `w` cream, `d` charcoal, `n` brown.

Each colour's blasters must carry exactly the shots its cubes need: one per cube and two per ice cube. Then check that the level can be won:

```bash
node tools/validate-levels.js
```

It reports each level as solvable or explains what's wrong (wrong shot totals, an unknown colour, no winning order). Add `--path` to print a winning lane order.

### Changing the built-in levels

The built-in sculptures are drawn with small voxel helpers in `tools/sculptures.js`. `tools/build-levels.js` turns them into the plain data in `js/levels.js` and searches for blaster queues that are solvable and match each level's difficulty target:

```bash
node tools/build-levels.js      # rebuild all levels (about 30 s)
node tools/build-levels.js 9    # rebuild level 9 only
```

## Deploy

It's a static site. Upload the folder as it is (you can leave out `tools/` and `README.md`) to any static host, such as GitHub Pages, Netlify, Cloudflare Pages, or a `public/` folder of an existing site. When you deploy a change, bump `VERSION` in `sw.js` so returning players drop their old cached copy.

## Privacy

- The page's Content-Security-Policy is `default-src 'self'` with `connect-src 'none'`, so the browser itself refuses any network request the page might attempt. Scripts, styles and fonts can only come from the game's own files.
- The service worker caches only the game's own files.
- `localStorage` key `chipaway:v1` holds cleared levels, seen tutorials and settings. **Settings → Reset all progress** deletes it.
- There are no cookies, ads, analytics, accounts, leaderboards, purchases, energy or lives.

## Files

```
index.html             page shell and dialogs
css/style.css          all styles (Fredoka embedded)
js/engine.js           the rules: pure, deterministic, shared with the tools
js/palette.js          colours and their shapes
js/levels.js           built-in levels (generated)
js/custom-levels.js    your levels
js/scene.js            Three.js rendering, effects and drag-to-turn
js/audio.js            Web Audio sound effects
js/main.js             screens, game loop, saving
sw.js, manifest.webmanifest, icons/   offline install
vendor/three.min.js    Three.js r181 (MIT), bundled from tools/three-entry.js
tools/                 level builder, validator, solver-backed checks, local server
```

To rebuild the Three.js bundle (only needed if you upgrade it), run `npm install three esbuild` in a scratch folder and then `npx esbuild tools/three-entry.js --bundle --minify --format=iife --global-name=THREE --outfile=vendor/three.min.js`.

## Credits and licences

- Game code: MIT.
- Three.js: MIT (`vendor/three-LICENSE.txt`).
- Fredoka typeface: SIL Open Font License 1.1 (`fonts/OFL.txt`).

## Ideas for next time

- A level editor in the game: paint layers on a grid, and a built-in solver check before you can save.
- A daily puzzle generated from the date (still offline and deterministic), with a streak counter kept locally.
- Hint button: the solver already knows a winning order, so it could highlight the next safe lane.
- More mechanics: a "bomb" blaster that clears a 3×3 patch, cubes that change colour when hit, and conveyor lanes that rotate.
- Per-level best-move counts and an optional "no undo" star.
- Haptic feedback on phones (Vibration API), off by default.
