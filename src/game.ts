// CLUTCH! — game core: loop, spawning, input, enemies, scoring, juice.
// Canvas 960x540, three lanes (A / MID / B). The player is the last one
// alive: kill the planter before the Core is planted, survive 45 seconds.

import { Sfx } from './audio';
import { loadTop5, qualifies, saveScore } from './storage';
import type { Enemy, EnemyKind, LaneId, Particle, Phase, ScoreBreakdown, ScoreEntry } from './types';
import { C } from './types';

export interface HudRefs {
  hpFill: HTMLElement;
  hpNum: HTMLElement;
  timer: HTMLElement;
  score: HTMLElement;
  ammo: HTMLElement;
  reloadHint: HTMLElement;
  stareWarn: HTMLElement;
  plantWarn: HTMLElement;
}

export interface EndScreen {
  show(bd: ScoreBreakdown, top5: ScoreEntry[], canSave: boolean): void;
}

const KIND_COLOR: Record<EnemyKind, string> = {
  planter: '#ff8c00',
  flanker: '#70a1ff',
  shielded: '#7bed9f',
  shooter: '#ff4757',
};
const KIND_LABEL: Record<EnemyKind, string> = {
  planter: 'PLANTER',
  flanker: 'FLANKER',
  shielded: 'SHIELD',
  shooter: 'SHOOTER',
};

const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export class Game {
  private ctx: CanvasRenderingContext2D;
  private sfx = new Sfx();
  private raf = 0;
  private lastT = 0;
  private timeScale = 1;
  private slowmoT = 0;

  phase: Phase = 'menu';
  private timeLeft: number = C.ROUND_LEN;
  private elapsed = 0;
  private hp: number = C.MAX_HP;
  private ammo = C.AMMO_MAX;
  private reloading = false;
  private reloadT = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private enemies: Enemy[] = [];
  private particles: Particle[] = [];
  private shake = 0;
  private nextId = 1;
  private spawnT: number = C.SPAWN_FIRST;
  private planterSpawned = false;
  private plantAlarmed = false;
  private mouse = { x: C.W / 2, y: C.H / 2 };
  private mouseLane: LaneId = 1;
  private laneSince = 0;
  private staring = false;
  private telegraphs: { x: number; y: number; t: number; dmg: number }[] = [];
  private flashRed = 0;
  private endReason = '';
  private ended = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private hud: HudRefs,
    private endScreen: EndScreen,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    this.ctx = ctx;
    canvas.addEventListener('mousemove', (e) => this.onMove(e));
    canvas.addEventListener('mousedown', (e) => this.onShoot(e));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'r' || e.key === 'R') this.startReload();
    });
  }

  start(): void {
    this.sfx.unlock();
    this.reset();
    this.phase = 'playing';
    this.lastT = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  private reset(): void {
    this.timeLeft = C.ROUND_LEN;
    this.elapsed = 0;
    this.hp = C.MAX_HP;
    this.ammo = C.AMMO_MAX;
    this.reloading = false;
    this.kills = 0;
    this.shots = 0;
    this.hits = 0;
    this.enemies = [];
    this.particles = [];
    this.telegraphs = [];
    this.shake = 0;
    this.timeScale = 1;
    this.slowmoT = 0;
    this.spawnT = C.SPAWN_FIRST;
    this.planterSpawned = false;
    this.plantAlarmed = false;
    this.staring = false;
    this.flashRed = 0;
    this.ended = false;
    this.endReason = '';
    this.syncHud();
  }

  // ---------- input ----------

  private canvasPos(e: MouseEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * C.W,
      y: ((e.clientY - r.top) / r.height) * C.H,
    };
  }

  private onMove(e: MouseEvent): void {
    const p = this.canvasPos(e);
    this.mouse = p;
    const lane = (p.x < C.W / 3 ? 0 : p.x < (2 * C.W) / 3 ? 1 : 2) as LaneId;
    if (lane !== this.mouseLane) {
      this.mouseLane = lane;
      this.laneSince = 0;
    }
  }

  private onShoot(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    this.mouse = this.canvasPos(e);
    this.shoot();
  }

  private shoot(): void {
    if (this.reloading) return;
    if (this.ammo <= 0) {
      this.sfx.dryClick();
      return;
    }
    this.ammo--;
    this.shots++;
    this.sfx.shoot();
    // Hit test: topmost visible enemy under the crosshair wins.
    const target = [...this.enemies]
      .reverse()
      .find((en) => en.state !== 'hiding' && Math.hypot(this.mouse.x - en.x, this.mouse.y - en.y) <= en.radius + 6);
    if (target) {
      this.hits++;
      this.damageEnemy(target);
    }
    this.spawnMuzzle();
    this.syncHud();
  }

  private startReload(): void {
    if (this.phase !== 'playing' || this.reloading || this.ammo === C.AMMO_MAX) return;
    this.reloading = true;
    this.reloadT = C.RELOAD_TIME;
    this.sfx.reloadStart();
    this.syncHud();
  }

  // ---------- enemies ----------

  private spawn(kind: EnemyKind, lane?: LaneId): Enemy {
    const l = lane ?? this.pickSpawnLane();
    // Don't stack enemies on top of each other in the same lane.
    let y = this.peekY(l);
    for (const other of this.enemies) {
      if (other.lane === l && other.state !== 'hiding' && Math.abs(y - other.y) < 90) {
        y = clamp(y + 95, 150, 375);
        if (Math.abs(y - other.y) < 90) y = clamp(y - 190, 150, 375);
      }
    }
    const en: Enemy = {
      id: this.nextId++,
      kind,
      lane: l,
      x: C.LANE_X[l],
      targetX: C.LANE_X[l],
      y,
      radius: kind === 'shielded' ? 40 : 34,
      hp: kind === 'shielded' ? 2 : 1,
      maxHp: kind === 'shielded' ? 2 : 1,
      state: kind === 'flanker' ? 'warning' : 'peeking',
      stateT: 0,
      peekFor: rand(C.PEEK_MIN, C.PEEK_MAX),
      shootT: rand(0.9, 1.6),
      plantT: 0,
      switchTo: kind === 'flanker' ? this.otherLane(l) : null,
      popT: 0,
    };
    if (kind === 'flanker') this.sfx.flankWarn();
    this.enemies.push(en);
    return en;
  }

  /** Pick a lane with room: prefer lanes with fewer than 2 visible enemies. */
  private pickSpawnLane(): LaneId {
    const order = ([0, 1, 2] as LaneId[]).sort(() => Math.random() - 0.5);
    for (const l of order) {
      const inLane = this.enemies.filter((e) => e.lane === l && e.state !== 'hiding');
      if (inLane.length < 2) return l;
    }
    return order[0];
  }

  private peekY(lane: LaneId): number {
    // Vary depth per lane so the scene reads as a street, not a grid.
    return [215, 265, 205][lane] + rand(-14, 14);
  }

  private otherLane(lane: LaneId): LaneId {
    const others = ([0, 1, 2] as LaneId[]).filter((l) => l !== lane);
    return others[Math.floor(Math.random() * others.length)];
  }

  private damageEnemy(en: Enemy): void {
    en.hp--;
    if (en.kind === 'shielded' && en.hp === 1) {
      this.sfx.shieldBreak();
      this.burst(en.x, en.y, '#7bed9f', 14);
      return; // shield absorbed the hit
    }
    this.sfx.kill();
    this.burst(en.x, en.y, KIND_COLOR[en.kind], 26);
    this.shake = Math.max(this.shake, 7);
    this.kills++;
    this.enemies = this.enemies.filter((e) => e.id !== en.id);
    this.syncHud();
  }

  /** Enemy fires a telegraphed shot at the player. */
  private enemyShoot(en: Enemy): void {
    const staringPenalty = this.staring ? C.STARE_BONUS_DAMAGE : 0;
    this.telegraphs.push({ x: en.x, y: en.y, t: C.SHOT_TELEGRAPH, dmg: C.SHOT_DAMAGE + staringPenalty });
  }

  private updateEnemies(dt: number): void {
    // Spawning schedule.
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.visibleCount() < C.MAX_VISIBLE) {
      const progress = this.elapsed / C.ROUND_LEN;
      const interval = C.SPAWN_INTERVAL_START + (C.SPAWN_INTERVAL_END - C.SPAWN_INTERVAL_START) * progress;
      this.spawnT = interval * rand(0.8, 1.2);
      const roll = Math.random();
      if (!this.planterSpawned && this.elapsed >= C.PLANTER_APPEAR_AT) {
        this.planterSpawned = true;
        this.spawn('planter');
      } else if (this.elapsed >= C.SHIELDED_FROM && roll < 0.25) {
        this.spawn('shielded');
      } else if (this.elapsed >= C.FLANKER_FROM && roll < 0.5) {
        this.spawn('flanker');
      } else {
        this.spawn('shooter');
      }
    }

    for (const en of this.enemies) {
      en.stateT += dt;
      en.popT = Math.min(1, en.popT + dt * 5);
      if (en.state === 'warning') {
        if (en.stateT >= C.FLANKER_WARN && en.switchTo !== null) {
          en.lane = en.switchTo;
          en.targetX = C.LANE_X[en.switchTo];
          en.y = this.peekY(en.switchTo);
          en.switchTo = null;
          en.state = 'peeking';
          en.stateT = 0;
          en.peekFor = rand(C.PEEK_MIN, C.PEEK_MAX);
        }
        continue;
      }
      // Flanker slides toward its target lane.
      if (en.x !== en.targetX) {
        const step = (en.targetX - en.x) * Math.min(1, dt * 8);
        en.x += step;
        if (Math.abs(en.targetX - en.x) < 2) en.x = en.targetX;
      }
      if (en.state === 'peeking') {
        if (en.kind === 'planter') {
          en.plantT += dt / C.PLANT_TIME;
          if (en.plantT >= 0.5 && !this.plantAlarmed) {
            this.plantAlarmed = true;
            this.sfx.plantAlarm();
          }
          if (en.plantT >= 1) {
            this.endRound(false, 'The Core was planted. The round is lost.');
            return;
          }
        } else {
          // Shooting enemies fire on an interval; staring speeds them up.
          const interval = C.ENEMY_SHOT_INTERVAL * (this.staring ? C.STARE_SHOT_FACTOR : 1);
          en.shootT -= dt;
          if (en.shootT <= 0) {
            en.shootT = interval * rand(0.9, 1.2);
            this.enemyShoot(en);
          }
        }
        if (en.stateT >= en.peekFor) {
          en.state = 'hiding';
          en.stateT = 0;
        }
      } else if (en.state === 'hiding') {
        if (en.stateT >= rand(C.HIDE_MIN, C.HIDE_MAX)) {
          // Re-peek, sometimes in a new lane (shooters drift).
          if (en.kind !== 'planter' && Math.random() < 0.4) {
            en.lane = this.otherLane(en.lane);
            en.x = C.LANE_X[en.lane];
            en.targetX = en.x;
            en.y = this.peekY(en.lane);
          }
          en.state = 'peeking';
          en.stateT = 0;
          en.peekFor = rand(C.PEEK_MIN, C.PEEK_MAX);
          en.shootT = rand(0.9, 1.6);
        }
      }
    }
    // Planter that hid keeps planting when he re-peeks (plantT persists).
  }

  private visibleCount(): number {
    return this.enemies.filter((e) => e.state !== 'hiding').length;
  }

  // ---------- loop ----------

  private loop(t: number): void {
    const rawDt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    if (this.slowmoT > 0) {
      this.slowmoT -= rawDt;
      this.timeScale = C.SLOWMO_SCALE;
    } else {
      this.timeScale = 1;
    }
    const dt = rawDt * this.timeScale;
    if (this.phase === 'playing') this.update(dt, rawDt);
    this.updateFx(rawDt);
    this.render();
    if (this.phase !== 'menu') this.raf = requestAnimationFrame((n) => this.loop(n));
  }

  private update(dt: number, rawDt: number): void {
    this.elapsed += dt;
    this.timeLeft = Math.max(0, C.ROUND_LEN - this.elapsed);
    this.laneSince += dt;
    this.staring = this.laneSince > C.STARE_AFTER;

    // Reload.
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloading = false;
        this.ammo = C.AMMO_MAX;
        this.sfx.reloadDone();
      }
    }

    // Telegraphs resolve into damage.
    for (const tg of this.telegraphs) {
      tg.t -= dt;
      if (tg.t <= 0) {
        this.hp = Math.max(0, this.hp - tg.dmg);
        this.flashRed = 0.35;
        this.shake = Math.max(this.shake, 10);
        this.sfx.hurt();
        this.syncHud();
        if (this.hp <= 0) {
          this.endRound(false, 'You were taken down.');
          return;
        }
      }
    }
    this.telegraphs = this.telegraphs.filter((tg) => tg.t > 0);

    this.updateEnemies(dt);
    if (this.phase !== 'playing') return;

    if (this.timeLeft <= 0) {
      this.endRound(true, 'You survived the full 45 seconds. The Core never planted.');
      return;
    }
    this.flashRed = Math.max(0, this.flashRed - rawDt);
    this.syncHud();
  }

  private updateFx(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 26);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private spawnMuzzle(): void {
    this.burst(this.mouse.x, this.mouse.y, '#ffd32a', 6);
  }

  private burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(60, 320);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        life: rand(0.25, 0.6),
        maxLife: 0.6,
        size: rand(2, 5),
        color,
      });
    }
  }

  // ---------- scoring / end ----------

  private breakdown(win: boolean, reason: string): ScoreBreakdown {
    const accuracy = this.shots > 0 ? this.hits / this.shots : 0;
    const killScore = Math.round(this.kills * C.KILL_POINTS * (0.5 + accuracy));
    const timeBonus = win ? Math.round(this.timeLeft * 10) : 0;
    const clutchBonus = win && this.hp < C.CLUTCH_HP ? C.CLUTCH_BONUS : 0;
    return {
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      accuracy,
      killScore,
      timeBonus,
      clutchBonus,
      total: killScore + timeBonus + clutchBonus,
      win,
      reason,
    };
  }

  private endRound(win: boolean, reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.phase = win ? 'won' : 'lost';
    this.endReason = reason;
    this.slowmoT = C.SLOWMO_LEN;
    if (win) {
      this.sfx.win();
      this.burst(C.W / 2, C.H / 2, '#ffd32a', 60);
    } else {
      this.sfx.lose();
    }
    const bd = this.breakdown(win, reason);
    this.endScreen.show(bd, loadTop5(), qualifies(bd.total));
    this.syncHud();
  }

  // ---------- HUD ----------

  private syncHud(): void {
    const h = this.hud;
    h.hpFill.style.width = `${this.hp}%`;
    h.hpFill.classList.toggle('low', this.hp <= 25);
    h.hpNum.textContent = String(this.hp);
    h.timer.textContent = String(Math.ceil(this.timeLeft));
    h.timer.classList.toggle('urgent', this.timeLeft <= 10 && this.phase === 'playing');
    h.score.textContent = String(this.breakdownScoreSoFar());
    h.ammo.innerHTML = Array.from({ length: C.AMMO_MAX }, (_, i) =>
      `<span class="pip${i < this.ammo ? '' : ' empty'}">●</span>`).join('');
    h.reloadHint.classList.toggle('hidden', !this.reloading);
    h.stareWarn.classList.toggle('hidden', !this.staring || this.phase !== 'playing');
    const planterActive = this.enemies.some((e) => e.kind === 'planter' && e.state !== 'hiding');
    h.plantWarn.classList.toggle('hidden', !planterActive || this.phase !== 'playing');
  }

  private breakdownScoreSoFar(): number {
    const accuracy = this.shots > 0 ? this.hits / this.shots : 0;
    return Math.round(this.kills * C.KILL_POINTS * (0.5 + accuracy));
  }

  // ---------- rendering ----------

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    if (this.shake > 0.5) {
      ctx.translate(rand(-this.shake, this.shake) * 0.5, rand(-this.shake, this.shake) * 0.5);
    }
    this.drawArena(ctx);
    for (const en of this.enemies) this.drawEnemy(ctx, en);
    this.drawTelegraphs(ctx);
    this.drawParticles(ctx);
    if (this.phase === 'playing') this.drawCrosshair(ctx);
    ctx.restore();
    if (this.flashRed > 0) {
      ctx.fillStyle = `rgba(255, 40, 60, ${this.flashRed * 0.45})`;
      ctx.fillRect(0, 0, C.W, C.H);
    }
  }

  private drawArena(ctx: CanvasRenderingContext2D): void {
    // Floor.
    const grad = ctx.createLinearGradient(0, 0, 0, C.H);
    grad.addColorStop(0, '#1b1b2b');
    grad.addColorStop(1, '#101018');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, C.W, C.H);
    // Lane separators + labels.
    ctx.strokeStyle = '#2a2a3d';
    ctx.lineWidth = 2;
    for (const x of [C.W / 3, (2 * C.W) / 3]) {
      ctx.beginPath();
      ctx.moveTo(x, 76);
      ctx.lineTo(x, C.COVER_Y + 40);
      ctx.stroke();
    }
    ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    C.LANE_X.forEach((x, i) => {
      ctx.fillStyle = this.mouseLane === i && this.phase === 'playing' ? '#ffd32a' : '#55556e';
      ctx.fillText(`LANE ${C.LANE_NAMES[i]}`, x, 58);
    });
    // Cover line (enemies hide behind it).
    ctx.fillStyle = '#23233a';
    ctx.fillRect(0, C.COVER_Y, C.W, C.H - C.COVER_Y);
    ctx.fillStyle = '#2e2e48';
    ctx.fillRect(0, C.COVER_Y, C.W, 6);
    ctx.fillStyle = '#8a8aa8';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('— COVER — enemies peek from behind this line', C.W / 2, C.COVER_Y + 26);
    // Player position marker.
    ctx.fillStyle = '#ffd32a';
    ctx.beginPath();
    ctx.arc(C.W / 2, C.H - 24, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('YOU', C.W / 2, C.H - 20);
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, en: Enemy): void {
    if (en.state === 'hiding') return;
    const scale = 0.6 + 0.4 * en.popT;
    const r = en.radius * scale;
    const color = KIND_COLOR[en.kind];
    ctx.save();
    ctx.translate(en.x, en.y);
    if (en.state === 'warning') {
      // Flanker warning: flashing outline + "!".
      const on = Math.floor(en.stateT * 10) % 2 === 0;
      ctx.strokeStyle = on ? '#ffffff' : color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -r - 16);
      ctx.restore();
      return;
    }
    // Body.
    ctx.fillStyle = '#1e1e2e';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Head.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -r * 0.25, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    // Eyes (direction of intent).
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(-r * 0.16, -r * 0.3, 3, 0, Math.PI * 2);
    ctx.arc(r * 0.16, -r * 0.3, 3, 0, Math.PI * 2);
    ctx.fill();
    // Kind label.
    ctx.fillStyle = '#fff';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(KIND_LABEL[en.kind], 0, r * 0.72);
    if (en.kind === 'shielded' && en.hp === 2) {
      // Shield ring.
      ctx.strokeStyle = '#7bed9f';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (en.kind === 'planter') {
      // Plant progress ring.
      ctx.strokeStyle = '#ff8c00';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * en.plantT);
      ctx.stroke();
      ctx.fillStyle = '#ffb347';
      ctx.font = '900 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`${Math.round(en.plantT * 100)}%`, 0, -r - 16);
    }
    ctx.restore();
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D): void {
    for (const tg of this.telegraphs) {
      ctx.save();
      ctx.globalAlpha = clamp(tg.t / C.SHOT_TELEGRAPH, 0, 1);
      ctx.strokeStyle = '#ff4757';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(tg.x, tg.y);
      ctx.lineTo(C.W / 2, C.H - 24);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ff4757';
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D): void {
    const { x, y } = this.mouse;
    ctx.save();
    ctx.strokeStyle = this.reloading ? '#888' : '#ffd32a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 18, y);
    ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y);
    ctx.lineTo(x + 18, y);
    ctx.moveTo(x, y - 18);
    ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x, y + 18);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- test hook (test-only) ----------

  /** Minimal state for the Playwright smoke test. */
  debugState(): Record<string, unknown> {
    return {
      phase: this.phase,
      hp: this.hp,
      ammo: this.ammo,
      reloading: this.reloading,
      timeLeft: Math.round(this.timeLeft * 10) / 10,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      staring: this.staring,
      enemies: this.enemies.map((e) => ({
        id: e.id, kind: e.kind, lane: e.lane, state: e.state,
        hp: e.hp, plantT: Math.round(e.plantT * 100) / 100,
        x: Math.round(e.x), y: Math.round(e.y),
      })),
    };
  }

  /** Test-only: force-spawn an enemy of the given kind. */
  debugSpawn(kind: EnemyKind): void {
    if (this.phase !== 'playing') return;
    this.spawn(kind);
  }

  /** Test-only: jump the round clock (seconds remaining). */
  debugSetTimeLeft(s: number): void {
    this.elapsed = C.ROUND_LEN - s;
    this.timeLeft = s;
  }

  /** Test-only: expose the final breakdown after the round ends. */
  debugBreakdown(): ScoreBreakdown | null {
    if (this.phase !== 'won' && this.phase !== 'lost') return null;
    return this.breakdown(this.phase === 'won', this.endReason);
  }

  saveScore(name: string): ScoreEntry[] {
    const bd = this.debugBreakdown();
    if (!bd) return loadTop5();
    return saveScore(name, bd.total, bd.win);
  }
}
