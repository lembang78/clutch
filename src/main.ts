// CLUTCH! — boot + DOM wiring (menu, HUD, end screen, Top 5).
// The playfield itself is canvas; menus and HUD are DOM for crisp text
// and easy testability.

import { Game } from './game';
import type { EndScreen, HudRefs } from './game';
import type { ScoreBreakdown, ScoreEntry } from './types';
import { loadTop5 } from './storage';
import './style.css';

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el;
};

const canvas = $('game') as HTMLCanvasElement;
const hudEl = $('hud');
const menuEl = $('menu');
const endEl = $('end');

function renderTop5(el: HTMLElement, list: ScoreEntry[], highlightScore?: number): void {
  if (list.length === 0) {
    el.innerHTML = '<h3>TOP 5 TODAY</h3><p>No scores yet today — be the first.</p>';
    return;
  }
  el.innerHTML = '<h3>TOP 5 TODAY</h3>' + list
    .map((e, i) => `<div class="row${highlightScore === e.score ? ' me' : ''}"><span>${i + 1}. ${e.name}</span><span>${e.score}${e.win ? ' ★' : ''}</span></div>`)
    .join('');
}

const endScreen: EndScreen = {
  show(bd: ScoreBreakdown, top5: ScoreEntry[], canSave: boolean): void {
    hudEl.classList.add('hidden');
    endEl.classList.remove('hidden');
    $('end-title').textContent = bd.win ? 'YOU CLUTCHED IT!' : 'ROUND LOST';
    $('end-title').classList.toggle('lose', !bd.win);
    $('end-reason').textContent = bd.reason;
    $('end-breakdown').innerHTML =
      `Kills: <b>${bd.kills}</b> &nbsp;·&nbsp; Shots: <b>${bd.shots}</b> &nbsp;·&nbsp; Accuracy: <b>${Math.round(bd.accuracy * 100)}%</b><br>` +
      `Kill score: <b>${bd.killScore}</b> &nbsp;·&nbsp; Time bonus: <b>${bd.timeBonus}</b> &nbsp;·&nbsp; Clutch bonus: <b>${bd.clutchBonus}</b><br>` +
      `TOTAL: <b>${bd.total}</b>`;
    const row = $('initials-row');
    row.classList.toggle('hidden', !canSave);
    renderTop5($('end-top5'), top5);
    (window as unknown as { __clutchScore?: number }).__clutchScore = bd.total;
  },
};

const hud: HudRefs = {
  hpFill: $('hp-fill'),
  hpNum: $('hp-num'),
  timer: $('timer'),
  score: $('score'),
  ammo: $('ammo'),
  reloadHint: $('reload-hint'),
  stareWarn: $('stare-warn'),
  plantWarn: $('plant-warn'),
};

const game = new Game(canvas, hud, endScreen);

$('start-btn').addEventListener('click', () => {
  menuEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  game.start();
});

$('restart-btn').addEventListener('click', () => {
  endEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  game.start();
});

$('save-score-btn').addEventListener('click', () => {
  const input = $('initials') as HTMLInputElement;
  const list = game.saveScore(input.value.trim() || 'ACE');
  $('initials-row').classList.add('hidden');
  renderTop5($('end-top5'), list, (window as unknown as { __clutchScore?: number }).__clutchScore);
});

// Menu shows today's Top 5 on load.
renderTop5($('menu-top5'), loadTop5());

// Test-only hook for the Playwright smoke test.
(window as unknown as { __clutch: unknown }).__clutch = {
  state: () => game.debugState(),
  spawn: (kind: 'planter' | 'flanker' | 'shielded' | 'shooter') => game.debugSpawn(kind),
  setTimeLeft: (s: number) => game.debugSetTimeLeft(s),
  breakdown: () => game.debugBreakdown(),
  start: () => {
    menuEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    game.start();
  },
};
