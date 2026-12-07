// WebAudio synth sound effects — no audio files, everything generated.
// All calls are guarded: if the AudioContext cannot start (headless,
// no user gesture yet), effects silently no-op.

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private unlocked = false;

  /** Call from a user gesture (Start button) to enable audio. */
  unlock(): void {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.25;
      this.master.connect(this.ctx.destination);
      this.unlocked = true;
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      /* audio is best-effort */
    }
  }

  private noise(dur: number, vol: number, lowpass = 4000): void {
    if (!this.ctx || !this.master) return;
    try {
      const t0 = this.ctx.currentTime;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(t0);
    } catch {
      /* audio is best-effort */
    }
  }

  shoot(): void { this.noise(0.09, 0.5, 3000); this.tone(180, 0.08, 'square', 0.25, 60); }
  dryClick(): void { this.tone(1200, 0.04, 'square', 0.15); }
  reloadStart(): void { this.tone(500, 0.05, 'square', 0.2); this.tone(700, 0.05, 'square', 0.2, undefined, 0.12); }
  reloadDone(): void { this.tone(900, 0.06, 'square', 0.25); this.tone(1200, 0.06, 'square', 0.2, undefined, 0.08); }
  hit(): void { this.tone(220, 0.08, 'triangle', 0.4, 110); }
  kill(): void { this.tone(520, 0.22, 'sawtooth', 0.3, 90); this.noise(0.15, 0.3, 2000); }
  shieldBreak(): void { this.tone(1400, 0.15, 'square', 0.25, 500); this.noise(0.1, 0.2, 6000); }
  hurt(): void { this.tone(140, 0.25, 'sawtooth', 0.5, 50); }
  plantAlarm(): void { this.tone(880, 0.12, 'sawtooth', 0.3, 880); this.tone(880, 0.12, 'sawtooth', 0.3, 880, 0.18); }
  flankWarn(): void { this.tone(660, 0.1, 'square', 0.25, 990); }
  win(): void { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.35, undefined, i * 0.12)); }
  lose(): void { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.3, undefined, i * 0.16)); }
}
