import { store } from './storage';

/** Files live in public/audio/<name>.mp3; sources and licences are listed in CREDITS.md. */
const SFX = {
  click: 0.35, build: 0.7, upgrade: 0.6, sell: 0.55, bolt: 0.3, heavybolt: 0.6, catapult: 0.55, explosion: 0.6, meteor: 0.85, ice: 0.32, freeze: 0.6, lightning: 0.4, smite: 0.85,
  bones: 0.42, ghost: 0.4, shield: 0.55, cast: 0.5, roar: 0.95, leak: 0.8, horn: 0.6, win: 0.8, lose: 0.8,
  musket: 0.45, volley: 0.55, marksman: 0.6, cannon: 0.55, siege: 0.8, axe: 0.35, axehit: 0.3, flask: 0.4, plague: 0.5, arcane: 0.35, arcanehit: 0.3, beam: 0.3, skill: 0.8, skillhit: 0.95, guard: 0.8, drum: 0.95, loot: 0.6, blade: 0.26, fallen: 0.45, march: 0.6,
} as const;
const LOOPS = { wind: 0.32, music: 0.34, boss: 0.45 } as const;
/** The two things a player may want louder or softer: the score, and everything else. */
export type Channel = 'music' | 'sfx';
export type Sfx = keyof typeof SFX;
type Loop = keyof typeof LOOPS;

function readVolume(channel: Channel): number {
  const v = Number.parseFloat(store.get(`td.volume.${channel}`) ?? store.get('td.volume') ?? ''); // older versions had one volume for everything
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.7;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<Channel, GainNode>;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loops = new Map<Loop, GainNode>();
  private readonly lastPlayed = new Map<Sfx, number>();
  /** What every loop should be at, also while its file is still on the way. */
  private readonly wanted = new Map<Loop, number>([['wind', 1], ['music', 1]]);
  readonly volume: Record<Channel, number> = { music: readVolume('music'), sfx: readVolume('sfx') };
  muted = store.get('td.muted') === '1';

  /** Must be called from a user gesture. The opening sound plays as soon as it has arrived. */
  async start(opening: Sfx): Promise<void> {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    this.master = this.ctx.createGain();
    this.master.connect(limiter).connect(this.ctx.destination);
    this.buses = { music: this.ctx.createGain(), sfx: this.ctx.createGain() };
    for (const bus of Object.values(this.buses)) bus.connect(this.master);
    this.apply();
    await Promise.all([...Object.keys(SFX), ...Object.keys(LOOPS)].map(async (name) => {
      try {
        const res = await fetch(`./audio/${name}.mp3`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.buffers.set(name, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
        if (name === opening) this.play(opening);
        if (name in LOOPS) this.loop(name as Loop, this.wanted.get(name as Loop) ?? 0);
      } catch (e) { console.warn(`audio "${name}" unavailable:`, e); }
    }));
  }

  private apply(): void {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.05);
    for (const c of ['music', 'sfx'] as const) this.buses[c].gain.setTargetAtTime(this.volume[c], this.ctx.currentTime, 0.05);
  }
  setVolume(channel: Channel, v: number): void { this.volume[channel] = v; store.set(`td.volume.${channel}`, String(v)); this.apply(); }
  toggleMute(): boolean { this.muted = !this.muted; store.set('td.muted', this.muted ? '1' : '0'); this.apply(); return this.muted; }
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
    src.connect(g).connect(pan).connect(this.buses.sfx);
    src.start();
  }

  loop(name: Loop, level: number, fade = 2): void {
    this.wanted.set(name, level);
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
      src.connect(g).connect(this.buses[name === 'wind' ? 'sfx' : 'music']);
      src.start();
      this.loops.set(name, g);
    }
    g.gain.setTargetAtTime(level * LOOPS[name], this.ctx.currentTime, fade / 3);
  }
}
