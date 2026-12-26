# Falling Icarus 3D

A real-time 3D rendering edition of [Falling Icarus](https://github.com/SnakeWard/Falling-Icarus), preserving the original top-down gameplay, combat simulation, progression, controls, hangar, soundtrack, and mobile interface.

The original game rules remain authoritative. Three.js mirrors live gameplay entities with modeled ships, enemies, capital bosses, weapon orbs, hardpoints, projectiles, shields, hazards, telegraphs, particles, and cinematic camera motion. Collision coordinates and pickup tap targets are unchanged.

## Included gameplay

- Campaign, Evolve, and Forever War
- Mortal, Guardian, Archangel, and Seraphim difficulties
- Modular hulls, wings, cores, shields, AI modules, thrusters, and cosmetic liveries
- Primary, secondary, and orbital weapon mastery
- Autopilot, steering-only, gunnery-only, and full-manual control with score multipliers
- Adaptive formations, evolving enemies, multi-phase bosses, Mega Bosses, and capital-ship gauntlets
- Supply capsules, repairs, powerups, local saves, global-score integration, music, and synthesized effects
- Responsive touch joystick, hold-to-fire button, keyboard controls, pause, restart, and offline play
- Installable PWA with locally hosted fonts and cached audio

## Run locally

```sh
npm install
npm run dev
```

Installation retrieves the original simulation, soundtrack, Worker files, and licensed fonts from the pinned source commit, then generates the install icons. Existing assets are kept on subsequent installs.

Open the local Vite address in a modern WebGL-capable browser. If WebGL initialization fails, the game retains the original Canvas 2D presentation as a fallback.

## Production build

```sh
npm run build
npm run preview
```

The static site is written to `dist/`. No external asset service is required at runtime.

## Controls

- **WASD / arrow keys:** steer in steering-enabled modes
- **Space:** fire in manual-gunnery modes; advance from the title; skip cinematics
- **Pointer/touch drag:** steer when manual steering is active
- **On-screen joystick and FIRE:** mobile manual flight
- **C:** toggle autopilot/manual during Forever War
- **P / Escape:** pause or resume
- **M / N:** toggle sound effects / music
- **Tap or click capsules:** collect falling supplies

## Global scores and Cloudflare

The original Worker and Durable Object configuration are included as `worker.mjs` and `wrangler.jsonc`.

For a Cloudflare deployment with shared scores enabled:

```sh
VITE_SCORES_ENABLED=true npm run build
npx wrangler dev
```

For an ordinary static build, score-service calls are disabled cleanly and the game remains playable offline. This prevents a static preview from producing API errors. The Worker still provides the original casual leaderboard model: browser-calculated scores, run tickets, rate limits, sanity checks, and no verified replays or reserved callsigns.

Local progression and settings remain browser-local. Clearing site data removes them.

## Verification

```sh
npm run build
npm run verify
```

The smoke test serves the production build, checks the WebGL drawing buffer, enters manual play through the original title/hangar flow, verifies W/D direction mapping, exercises pause, captures three states, and rejects console errors or 404s.

On Linux environments where headless Chromium cannot initialize WebGL, use a virtual display:

```sh
HEADFUL=1 xvfb-run -a node scripts/verify-game.mjs
```

The 3D runtime also exposes `window.__icarus3DStats()` for draw-call, triangle, model, texture, and renderer inspection. Software-rendered browser checks establish correctness, not real-GPU performance.

## Project structure

- `src/game/original.html` — original interface and authoritative gameplay simulation
- `src/game/boot.ts` — lifecycle, original-game bootstrap, renderer connection, and fallback
- `src/game/models.ts` — procedural 3D model factories
- `src/game/three-renderer.ts` — top-down renderer, pooled models, instanced effects, and diagnostics
- `src/pages/Home.tsx` — React mount lifecycle
- `public/` — soundtrack, local fonts, icons, manifest, and service worker
- `worker.mjs` — original Cloudflare leaderboard service

See `CREDITS.md` for asset and library attribution.
