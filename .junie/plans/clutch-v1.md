# CLUTCH! v1 — implementation plan

> Plan-mode artifact (Junie playbook: Ask → Plan → Code → verify).
> Status: v1 implemented from this plan on 7 Dec 2026.
> NOTE: Junie CLI is installed (v1468.30) and AUTHENTICATED on the VM
> (Roby's token, 7 Dec 2026), but the VM's egress proxy blocks its LLM
> calls (its HTTP client ignores proxy settings), so v1 was authored on
> the VM following the Junie playbook. Real Junie runs happen in WebStorm
> on Roby's laptop.

## Goal
Playable v1 of CLUTCH!: a 45-second 1v4 last-player-standing minigame in
the browser — mouse aim, click shoot, R reload — with three distinct enemy
types, scoring, Top 5 of the day, and juice (particles, shake, slow-mo,
synth sound). Must be more interesting than a plain aim trainer: target
priority, reload timing, lane attention, health management, planting timer.

## Stack
TypeScript + HTML5 canvas, Vite. No game dependencies. WebAudio synth for
sound. localStorage for Top 5. Playwright (headless Chromium) smoke test.

## Files
- `package.json`, `tsconfig.json` (strict), `vite.config.ts` (port 5173)
- `index.html` — canvas + DOM HUD + menu/end overlays
- `src/style.css` — dark arena styling, overlays, HUD
- `src/types.ts` — `LaneId`, `EnemyKind`, `Enemy`, constants block
- `src/audio.ts` — `Sfx` class: tone/noise synth helpers + named effects
- `src/storage.ts` — Top 5 of the day in localStorage (`clutch.top5.<date>`)
- `src/game.ts` — `Game` class: loop, spawning, input, enemies, scoring,
  particles, shake, slow-mo, rendering
- `src/main.ts` — boot, DOM wiring, `window.__clutch` test hook
- `tests/smoke.mjs` — Playwright smoke test (no console errors, shoot,
  reload, all three enemy types, full round, Top 5 persistence)
- `.junie/guidelines.md`, `.junie/plans/clutch-v1.md` (this file)
- `.idea/` — WebStorm project files + `npm run dev` run configuration

## Game design (v1)
- Canvas 960×540. Three lanes (A / Mid / B) at x = 180 / 480 / 780.
  Enemies peek from cover, hide, re-peek. Crosshair follows the mouse.
- Round: 45 s. Win = survive with the Core unplanted. Lose = HP 0 or the
  planter finishes planting.
- Ammo 6, reload 1.2 s (R). Clicking empty = dry-click + "PRESS R" hint.
- HP 100, no regen. Enemy shots telegraphed (0.35 s muzzle glow) then
  deal 10 damage.
- Stare mechanic: crosshair in one lane > 2 s → other-lane enemies fire
  ~40% faster and deal +6. HUD shows a "STARE" warning.
- Planter: appears ~5 s in, kneels in a lane, plant takes 8 s (progress
  ring + alarm past 50%). Kill him and the threat is gone. If the plant
  completes, the round is lost immediately.
- Flanker: warning flash (lane edge + "!" + sound) for 0.7 s, then slides
  to a random different lane and peeks there. Hittable during the warning.
- Shielded: 2 HP. First hit breaks the shield (blue shards + sound),
  second hit kills. Renders with a shield ring.
- Regular shooters: 1 HP, peek and fire on a ~3.2 s interval.
- Spawn pacing: first shooter ~2 s, planter ~5 s, flankers from ~12 s,
  shielded from ~18 s; spawn interval shrinks 2.2 s → 1.2 s over the round.
  Max ~4 visible enemies at once.
- Score: `round(kills * 100 * (0.5 + accuracy))` + win time bonus
  (`timeLeft * 10`) + clutch bonus 500 if the round is won with HP < 25.
  Accuracy = hits / shots (0 if no shots).
- Top 5 of the day: on round end, if the score qualifies, ask for 3-letter
  initials and save; list shown on menu and end screens; persists reload.
- Juice: hit/kill particles, screen shake on damage, slow-mo (0.3× for
  ~1 s) on round end, WebAudio synth for shoot/hit/kill/reload/plant
  alarm/hurt/win/lose.

## Verification (acceptance)
1. `npm run dev` serves the game; loads with zero console errors.
2. Playwright smoke test passes: load, shoot (ammo drops), R reloads,
   full 45 s round completes (win or lose), score computed, Top 5
   persists across reload.
3. Each enemy type verified via the `__clutch` hook: planter plant
   progress rises and is stopped by a kill; flanker changes lane after
   the warning; shielded survives 1 hit and dies on the 2nd.
4. Files + exact run/play commands listed in the final report.

## Out of scope for v1 (later phases)
Demo video, GitHub repo, Devpost submission, difficulty tuning from real
playtests, mobile/touch controls, extra modes.
