// Dev-only helper: captures menu + mid-round gameplay screenshots.
// Usage: node tests/screenshot.mjs   (starts `vite dev`, saves shots/*.png)
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECT = new URL('..', import.meta.url).pathname;
const BASE_URL = 'http://127.0.0.1:5173/';
const CHROME = path.join(os.homedir(), '.cache/ms-playwright/chromium-1193/chrome-linux/chrome');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // Spawn the vite binary directly (not via npm) so server.kill() ends it.
  const server = spawn(path.join(PROJECT, 'node_modules/.bin/vite'), [], { cwd: PROJECT, stdio: 'ignore' });
  let browser = null;
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(BASE_URL); if (r.ok) break; } catch { /* retry */ }
      await sleep(400);
    }
    browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu:not(.hidden)');
    fs.mkdirSync(path.join(PROJECT, 'shots'), { recursive: true });
    await page.screenshot({ path: path.join(PROJECT, 'shots/menu.png') });
    await page.click('#start-btn');
    await sleep(600);
    await page.evaluate(() => {
      window.__clutch.spawn('planter');
      window.__clutch.spawn('shielded');
      window.__clutch.spawn('shooter');
    });
    await sleep(900);
    const box = await page.locator('#game').boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.click(box.x + box.width * 0.19, box.y + box.height * 0.4);
    }
    await sleep(400);
    await page.screenshot({ path: path.join(PROJECT, 'shots/gameplay.png') });
    console.log('screenshots saved to shots/menu.png and shots/gameplay.png');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
