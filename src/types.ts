// Shared types + the single constants block for all gameplay numbers.
// (Guideline: no magic numbers scattered through the code.)

export type LaneId = 0 | 1 | 2;
export type EnemyKind = 'planter' | 'flanker' | 'shielded' | 'shooter';
export type Phase = 'menu' | 'playing' | 'won' | 'lost';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  lane: LaneId;
  /** Current x (px) — animates during flanker lane switches. */
  x: number;
  /** Target x for a flanker mid-switch. */
  targetX: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** 'warning' = flanker pre-switch flash; 'peeking' = visible & active; 'hiding' = behind cover. */
  state: 'warning' | 'peeking' | 'hiding';
  /** Seconds in the current state. */
  stateT: number;
  /** How long this peek lasts before hiding. */
  peekFor: number;
  /** Seconds until this enemy's next shot (shooters/flankers/shielded). */
  shootT: number;
  /** Planter only: 0..1 progress toward a finished plant. */
  plantT: number;
  /** Flanker only: lane it will switch to after the warning. */
  switchTo: LaneId | null;
  /** Spawn animation 0..1 (pop-in scale). */
  popT: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface ScoreEntry {
  name: string;
  score: number;
  win: boolean;
}

export interface ScoreBreakdown {
  kills: number;
  shots: number;
  hits: number;
  accuracy: number;
  killScore: number;
  timeBonus: number;
  clutchBonus: number;
  total: number;
  win: boolean;
  reason: string;
}

export const C = {
  W: 960,
  H: 540,
  LANE_X: [180, 480, 780] as const,
  LANE_NAMES: ['A', 'MID', 'B'] as const,
  COVER_Y: 400,
  ROUND_LEN: 45,
  MAX_HP: 100,
  AMMO_MAX: 6,
  RELOAD_TIME: 1.2,
  SHOT_DAMAGE: 10,
  STARE_BONUS_DAMAGE: 6,
  STARE_AFTER: 2.0,
  ENEMY_SHOT_INTERVAL: 3.2,
  STARE_SHOT_FACTOR: 0.6,
  SHOT_TELEGRAPH: 0.35,
  PLANTER_APPEAR_AT: 5,
  PLANT_TIME: 8,
  FLANKER_FROM: 12,
  FLANKER_WARN: 0.7,
  SHIELDED_FROM: 18,
  SPAWN_FIRST: 2,
  SPAWN_INTERVAL_START: 2.2,
  SPAWN_INTERVAL_END: 1.2,
  MAX_VISIBLE: 4,
  PEEK_MIN: 1.6,
  PEEK_MAX: 2.6,
  HIDE_MIN: 1.0,
  HIDE_MAX: 2.0,
  CLUTCH_HP: 25,
  CLUTCH_BONUS: 500,
  KILL_POINTS: 100,
  SLOWMO_SCALE: 0.3,
  SLOWMO_LEN: 1.0,
} as const;
