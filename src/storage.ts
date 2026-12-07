// Top 5 scores of the day — localStorage, keyed by local date.
// Shared booth feature across all three Cloud9 minigames.

import type { ScoreEntry } from './types';

const MAX_ENTRIES = 5;

function todayKey(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `clutch.top5.${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function loadTop5(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(todayKey());
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is ScoreEntry =>
        typeof e === 'object' && e !== null &&
        typeof (e as ScoreEntry).name === 'string' &&
        typeof (e as ScoreEntry).score === 'number')
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

/** Does this score make today's Top 5? */
export function qualifies(score: number): boolean {
  const list = loadTop5();
  return list.length < MAX_ENTRIES || score > list[list.length - 1].score;
}

export function saveScore(name: string, score: number, win: boolean): ScoreEntry[] {
  const list = loadTop5();
  list.push({ name: name.toUpperCase().slice(0, 3) || 'ACE', score, win });
  list.sort((a, b) => b.score - a.score);
  const trimmed = list.slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(todayKey(), JSON.stringify(trimmed));
  } catch {
    /* storage unavailable — Top 5 just won't persist */
  }
  return trimmed;
}
