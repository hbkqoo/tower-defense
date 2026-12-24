/** Files live in public/audio/<name>.mp3; sources and licences are listed in CREDITS.md. */
const SFX = {
  click: 0.35, build: 0.7, upgrade: 0.6, sell: 0.55, bolt: 0.3, heavybolt: 0.6, catapult: 0.55, explosion: 0.6, meteor: 0.85, ice: 0.32, freeze: 0.6, lightning: 0.4, smite: 0.85,
  bones: 0.42, ghost: 0.4, shield: 0.55, cast: 0.5, roar: 0.95, leak: 0.8, horn: 0.6, win: 0.8, lose: 0.8,
} as const;
const LOOPS = { wind: 0.32, music: 0.34, boss: 0.45 } as const;
export type Sfx = keyof typeof SFX;
type Loop = keyof typeof LOOPS;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loops = new Map<Loop, GainNode>();
  private readonly lastPlayed = new Map<Sfx, number>();
  volume = Number(localStorage.getItem('td.volume') ?? 0.7);
  muted = localStorage.getItem('td.muted') === '1';

  /** Must be called from a user gesture. */
  async start(): Promise<void> {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    this.master = this.ctx.createGain();
    this.master.connect(limiter).connect(this.ctx.destination);
    this.apply();
    await Promise.all([...Object.keys(SFX), ...Object.keys(LOOPS)].map(async (name) => {
      try {
        const res = await fetch(`./audio/${name}.mp3`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.buffers.set(name, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
      } catch (e) { console.warn(`audio "${name}" unavailable:`, e); }
    }));
    this.loop('wind', 1);
    this.loop('music', 1);
  }

  private apply(): void { if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05); }
  setVolume(v: number): void { this.volume = v; localStorage.setItem('td.volume', String(v)); this.apply(); }
  toggleMute(): boolean { this.muted = !this.muted; localStorage.setItem('td.muted', this.muted ? '1' : '0'); this.apply(); return this.muted; }
  suspend(on: boolean): void { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }

  /** x is the board position (-24..24), used for stereo panning. */
  play(name: Sfx, x = 0, gain = 1): void {
    const buffer = this.buffers.get(name);
    if (!this.ctx || !buffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < 0.045) return; // many towers firing at once would only get louder, not richer
    this.lastPlayed.set(name, now);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.93 + Math.random() * 0.14;
    const g = this.ctx.createGain();
    g.gain.value = SFX[name] * gain;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.7, Math.min(0.7, x / 30));
    src.connect(g).connect(pan).connect(this.master);
    src.start();
  }

  loop(name: Loop, level: number, fade = 2): void {
    if (!this.ctx) return;
    let g = this.loops.get(name);
    if (!g) {
      const buffer = this.buffers.get(name);
      if (!buffer || level === 0) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.master);
      src.start();
      this.loops.set(name, g);
    }
    g.gain.setTargetAtTime(level * LOOPS[name], this.ctx.currentTime, fade / 3);
  }
}
