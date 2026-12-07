// CLUTCH! v1 smoke test — headless Chromium via playwright-core.
// Usage: npm run test:smoke   (starts `vite dev`, runs checks, kills it)
// Exit 0 = all checks pass, 1 = any failure. No console errors allowed.

import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECT = new URL('..', import.meta.url).pathname;
const BASE_URL = 'http://127.0.0.1:5173/';
const CHROME = path.join(os.homedir(), '.cache/ms-playwright/chromium-1193/chrome-linux/chrome');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(proc, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) return true;
    } catch { /* not up yet */ }
    if (proc.exitCode !== null) throw new Error(`dev server exited early (code ${proc.exitCode})`);
    await sleep(400);
  }
  throw new Error('dev server did not come up in time');
}

async function main() {
  if (!fs.existsSync(CHROME)) throw new Error(`chromium binary not found at ${CHROME}`);
  // Spawn the vite binary directly (not via npm) so server.kill() ends it.
  const server = spawn(path.join(PROJECT, 'node_modules/.bin/vite'), [], { cwd: PROJECT, stdio: 'ignore' });
  let browser = null;
  const consoleErrors = [];
  try {
    await waitForServer(server);
    browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

    const state = () => page.evaluate(() => window.__clutch.state());
    // Convert game coords (960x540) to page coords via the canvas box.
    const toPage = async (gx, gy) => {
      const box = await page.locator('#game').boundingBox();
      if (!box) throw new Error('no canvas box');
      return { x: box.x + (gx / 960) * box.width, y: box.y + (gy / 540) * box.height };
    };
    const clickGame = async (gx, gy) => {
      const p = await toPage(gx, gy);
      await page.mouse.move(p.x, p.y);
      await page.mouse.click(p.x, p.y);
    };
    const killKind = async (kind, maxClicks = 5) => {
      for (let i = 0; i < maxClicks; i++) {
        const s = await state();
        const en = s.enemies.find((e) => e.kind === kind && e.state !== 'hiding');
        if (!en) return true;
        await clickGame(en.x, en.y);
        await sleep(120);
      }
      const s = await state();
      return !s.enemies.some((e) => e.kind === kind);
    };

    // 1. Page loads.
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu:not(.hidden)', { timeout: 8000 });
    check('page loads, menu visible', await page.locator('#game').isVisible());
    check('menu shows Top 5 section', (await page.locator('#menu-top5').textContent())?.includes('TOP 5') ?? false);

    // 2. Start the round.
    await page.click('#start-btn');
    await sleep(400);
    let s = await state();
    check('round starts (phase=playing)', s.phase === 'playing', `phase=${s.phase}`);
    check('HUD visible', await page.locator('#hud:not(.hidden)').isVisible());

    // 3. Shooting consumes ammo.
    await clickGame(480, 270);
    await sleep(150);
    s = await state();
    check('click shoots (shots=1, ammo=5)', s.shots === 1 && s.ammo === 5, `shots=${s.shots} ammo=${s.ammo}`);

    // 4. Reload with R.
    await page.keyboard.press('r');
    await sleep(200);
    s = await state();
    check('R starts reload', s.reloading === true, `reloading=${s.reloading}`);
    await sleep(1400);
    s = await state();
    check('reload completes (ammo=6)', s.ammo === 6 && s.reloading === false, `ammo=${s.ammo}`);

    // 5. Planter: plant progress rises, kill stops it.
    await page.evaluate(() => window.__clutch.spawn('planter'));
    await sleep(700);
    s = await state();
    const planter1 = s.enemies.find((e) => e.kind === 'planter');
    check('planter spawns', !!planter1, planter1 ? `state=${planter1.state} plantT=${planter1.plantT}` : 'none');
    const p1 = planter1 ? planter1.plantT : 0;
    await sleep(1000);
    s = await state();
    const planter2 = s.enemies.find((e) => e.kind === 'planter');
    const p2 = planter2 ? planter2.plantT : 0;
    check('planter plant progress rises', p2 > p1, `${p1} -> ${p2}`);
    check('planter killed by click', await killKind('planter'));

    // 6. Flanker: warning, then switches lane.
    await page.evaluate(() => window.__clutch.spawn('flanker'));
    await sleep(250);
    s = await state();
    const fl1 = s.enemies.find((e) => e.kind === 'flanker');
    const laneBefore = fl1 ? fl1.lane : -1;
    check('flanker warns first', !!fl1 && fl1.state === 'warning', fl1 ? `state=${fl1.state} lane=${fl1.lane}` : 'none');
    await sleep(1200);
    s = await state();
    const fl2 = s.enemies.find((e) => e.kind === 'flanker');
    check('flanker switches lane after warning', !!fl2 && fl2.state === 'peeking' && fl2.lane !== laneBefore,
      fl2 ? `lane ${laneBefore} -> ${fl2.lane}, state=${fl2.state}` : 'gone');
    await killKind('flanker');

    // 7. Shielded: survives 1 hit, dies on the 2nd.
    await page.evaluate(() => window.__clutch.spawn('shielded'));
    await sleep(300);
    s = await state();
    const sh1 = s.enemies.find((e) => e.kind === 'shielded');
    if (sh1) await clickGame(sh1.x, sh1.y);
    await sleep(200);
    s = await state();
    const sh2 = s.enemies.find((e) => e.kind === 'shielded');
    check('shielded survives first hit (hp 2 -> 1)', !!sh2 && sh2.hp === 1, sh2 ? `hp=${sh2.hp}` : 'gone too early');
    if (sh2) await clickGame(sh2.x, sh2.y);
    await sleep(200);
    s = await state();
    check('shielded dies on second hit', !s.enemies.some((e) => e.kind === 'shielded'));

    // 8. Full round: jump clock to the last 2 seconds, round must end.
    await killKind('planter'); // never let a plant end the round early
    await page.evaluate(() => window.__clutch.setTimeLeft(2));
    await sleep(3000);
    s = await state();
    check('round ends (won or lost)', s.phase === 'won' || s.phase === 'lost', `phase=${s.phase}`);
    const bd = await page.evaluate(() => window.__clutch.breakdown());
    check('score computed', !!bd && typeof bd.total === 'number' && bd.total >= 0,
      bd ? `total=${bd.total} kills=${bd.kills} acc=${Math.round(bd.accuracy * 100)}%` : 'no breakdown');
    check('end screen visible', await page.locator('#end:not(.hidden)').isVisible());

    // 9. Top 5: save with initials, persists across reload.
    const saveVisible = await page.locator('#initials-row:not(.hidden)').isVisible().catch(() => false);
    if (saveVisible) {
      await page.fill('#initials', 'TST');
      await page.click('#save-score-btn');
      await sleep(300);
      const endTop5 = (await page.locator('#end-top5').textContent()) ?? '';
      check('Top 5 saves initials', endTop5.includes('TST'), endTop5.slice(0, 80));
    } else {
      check('Top 5 saves initials', true, 'score did not qualify for Top 5 (skipped)');
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu-top5', { timeout: 8000 });
    const menuTop5 = (await page.locator('#menu-top5').textContent()) ?? '';
    check('Top 5 persists across reload', menuTop5.includes('TST'), menuTop5.slice(0, 80));

    // 10. No console errors anywhere.
    check('no console/page errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    console.log('FAILED: ' + failed.map((f) => f.name).join(', '));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('SMOKE TEST ERROR:', e.message);
  process.exit(1);
});
