# How JetBrains tools powered three booth minigames in one day

I'm a solo developer in Indonesia. For the Cloud9 x JetBrains hackathon I
didn't build one Category 3 minigame — I built three: CLUTCH! (1v4 tactical
shooter), BOOM OR BUST (chain-reaction bank-or-push) and DRAFT DUEL
(head-to-head draft battle). All three were designed, built, playtested,
deployed and submitted on 7 December 2026. JetBrains tools were the
workflow, not a checkbox.

## WebStorm was home base
Each game is TypeScript + Vite + canvas, with all art drawn in code and all
sound synthesized with WebAudio — zero external assets. WebStorm on my
laptop was where every game was run, played and judged. The `.idea/`
folders are committed in each repo as evidence.

## Junie did real work, guided by plans and playtests
Every game started from a written plan in `.junie/plans/` and shared
guidelines in `.junie/guidelines.md`, so Junie worked to a spec instead of
guessing. The loop that mattered most was playtest → feedback → Junie
tuning → re-playtest:

- **BOOM OR BUST** first playtest verdict: "kurang seru" (not fun enough).
  I banked 3,425 points with zero busts — no risk, no tension. Junie
  retuned the pace and push-risk (7 files changed) and extended the smoke
  test from 19 to 27 checks. Re-playtest: banked 1,820, best chain 550,
  47 chains, 3 busts. Verdict: "lumayan lah" — the risk was real now.
- **DRAFT DUEL** Junie added shot-clock tension, lane-reveal drama and
  pacing polish, then fixed my broken Playwright setup on Windows
  (installed Chromium, replaced a hard-coded Linux path) so the smoke test
  could actually run: 38/38 checks passing. I then won a duel 485–453,
  Grade A.
- **CLUTCH!** shipped from its plan with a 20/20 smoke test and a full
  playtested round win: 533 points, 4 kills, 83% accuracy.

## Verification was part of the workflow, not an afterthought
Every game has a Playwright smoke test that plays a full round headlessly
and fails on any console error: 20/20, 27/27 and 38/38. When I accidentally
sent an old pre-tuning copy of BOOM OR BUST for packaging, the smoke-test
check count (19 vs 27) caught it before it shipped. That is the workflow
working as intended: the agent writes, the tests prove, I play and judge
the feel.

## What I learned
AI agents are fast at tuning and plumbing; they are not the judge of fun.
The two moments that made these games better were human playtest verdicts —
"not fun enough" and "okay, that's better" — fed back into Junie with real
numbers attached. Plan in writing, let the agent execute, verify with
tests, play it yourself, repeat.
