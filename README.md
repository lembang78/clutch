# CLUTCH! — Cloud9 x JetBrains Hackathon 2026, Category 3 (Event Mini Game)

You're the last one alive. Four enemies, one planted Core, 45 seconds.
Clutch it or lose.

## Play

```bash
npm install
npm run dev        # serves on http://127.0.0.1:5173
```

- **Mouse** aim, **Click** shoot, **R** reload (6 bullets, 1.2s reload).
- Kill the **PLANTER** before the Core finishes planting, or the round is lost.
- The **FLANKER** flashes a warning, then switches to a random lane.
- **SHIELDED** enemies take 2 hits.
- Don't stare at one lane too long — enemies shoot back faster.
- Score = kills × accuracy multiplier + time bonus + clutch bonus (win under 25 HP).
- Top 5 scores of the day persist on-screen (localStorage + initials entry).

## Smoke test (Playwright, headless Chromium)

```bash
npm run test:smoke
```

Loads the game, shoots, reloads, verifies all three enemy types, plays a
full round, and checks Top 5 persistence across reload.

## JetBrains tools used (genuine)

- **WebStorm** — the IDE for this project (`.idea/` committed: run configs).
- **Junie CLI** — agent that planned (`.junie/plans/clutch-v1.md`) and wrote
  the code, following `.junie/guidelines.md`. Junie Lite (free tier).
- **Air Context CLI (`jbcontext`)** — semantic index of this codebase.

All art and sound are generated in code (canvas + WebAudio synth). No Riot
IP, no Cloud9 logos, no copied assets.

## Play it / watch it
- Live demo: https://lembang78.github.io/clutch/
- Demo video: https://youtu.be/h1-NRI5dpyk
- Verified: `npm run build` clean, Playwright smoke test 20/20 passing, zero console errors.

## What's Next
- Booth mode: attract screen, one-button restart, and a daily Top 5 that resets for each event day.
- Touch controls so the game runs on a booth tablet, not just mouse/keyboard.
- A second difficulty tier for returning players who already topped the board.
