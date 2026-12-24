import { ENEMIES, RULES, TOWERS, TOWER_KINDS, WAVES, type Branch, type EnemyKind, type TowerKind, type TowerStats } from '../sim/config';
import type { Enemy, Game, Tower } from '../sim/game';
import type { Gpu, QualityName } from '../render/quality';
import { ENEMY_ICON, ICON, TOWER_ICON } from './icons';

export interface HudActions {
  start(): void; callWave(): void; build(pad: number, kind: TowerKind): void; upgrade(t: Tower, b: Branch | null): void; sell(t: Tower): void; preview(kind: TowerKind | null): void; previewUpgrade(s: TowerStats | null): void;
  close(): void; pause(): void; speed(): void; mute(): void; restart(): void; quality(q: QualityName): void; volume(v: number): void;
}
export interface HudInfo { backend: string; gpu: Gpu; quality: QualityName; volume: number; muted: boolean }

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T => {
  const e = root.querySelector<T>(sel);
  if (!e) throw new Error(`missing element ${sel}`);
  return e;
};
const fmt = (n: number) => String(Number(n.toFixed(2)));

export class Hud {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private panelKey = '';
  private panelAt = 0;
  private readonly bossBar: HTMLElement;
  private toastTimer = 0;
  private readonly toasts: { title: string; text: string; icon: string; tone: string }[] = [];
  private last: Record<string, string> = {};

  constructor(host: HTMLElement, private readonly act: HudActions, private readonly info: HudInfo) {
    host.innerHTML = `
    <div class="hud" hidden>
      <div class="top">
        <div class="plate stats"><span class="stat life" title="聖火生命：歸零就輸">${ICON.life}<b data-k="lives"></b></span><span class="stat gold" title="金幣">${ICON.gold}<b data-k="gold"></b></span></div>
        <div class="plate wave"><small>波次</small><b data-k="wave"></b></div>
        <div class="plate tools">
          <button data-a="pause" title="暫停（空白鍵）">${ICON.pause}</button><button data-a="speed" class="speed" title="遊戲速度（F）"><span data-k="speed">1×</span></button>
          <button data-a="mute" title="靜音（M）">${ICON.sound}</button><button data-a="menu" title="選單（Esc）">${ICON.menu}</button>
        </div>
      </div>
      <div class="boss" hidden><div class="boss-name"></div><div class="boss-track"><i></i><em style="left:70%"></em><em style="left:40%"></em></div></div>
      <div class="toast" role="status" hidden></div>
      <div class="next plate">
        <div class="next-list"></div>
        <button class="call" data-a="call"><span class="call-title"></span><span class="call-sub"></span></button>
      </div>
      <div class="help">左鍵 選塔位　右鍵拖曳 旋轉　滾輪 縮放　WASD 移動</div>
      <div class="floaters"></div>
      <div class="panel" hidden></div>
    </div>
    <div class="overlay" data-k="overlay"></div>`;
    this.root = el(host, '.hud');
    this.panel = el(host, '.panel');
    this.bossBar = el(host, '.boss');
    this.overlay = el(host, '.overlay');
    host.addEventListener('click', (e) => this.onClick(e));
    this.panel.addEventListener('pointerover', (e) => this.onHover(e));
    this.panel.addEventListener('pointerleave', () => { act.preview(null); act.previewUpgrade(null); });
    this.panel.addEventListener('focusin', (e) => this.onHover(e));
    this.showIntro();
  }
  private readonly overlay: HTMLElement;
  private game: Game | null = null;
  private selected: { pad: number; tower: Tower | null } | null = null;

  private set(key: string, value: string): void {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el(this.root, `[data-k="${key}"]`).textContent = value;
  }

  // ---- input -------------------------------------------------------------
  private onClick(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-build],[data-up],[data-sell],[data-q]');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    // after an upgrade other buttons lie under the pointer: a double click must not buy a branch or sell the tower as well
    const again = e.detail > 1 || performance.now() - this.panelAt < 350;
    if (b.dataset.build && this.selected) { this.act.build(this.selected.pad, b.dataset.build as TowerKind); return; }
    if (b.dataset.up !== undefined && this.selected?.tower) {
      if (again) return;
      this.act.upgrade(this.selected.tower, (b.dataset.up || null) as Branch | null);
      return;
    }
    if (b.dataset.sell !== undefined && this.selected?.tower) { if (!again) this.act.sell(this.selected.tower); return; }
    if (b.dataset.q) { if (b.dataset.q !== this.info.quality) this.act.quality(b.dataset.q as QualityName); return; }
    switch (b.dataset.a) {
      case 'start': this.act.start(); break;
      case 'call': this.act.callWave(); break;
      case 'pause': case 'resume': case 'menu': this.act.pause(); break;
      case 'speed': this.act.speed(); break;
      case 'mute': this.act.mute(); break;
      case 'restart': this.act.restart(); break;
      case 'close': this.act.close(); break;
    }
  }
  private onHover(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-build],[data-up]');
    this.act.preview((b?.dataset.build as TowerKind | undefined) ?? null);
    const t = this.selected?.tower;
    const option = t && b?.dataset.up !== undefined ? this.game?.upgradesOf(t).find((o) => (o.branch ?? '') === b.dataset.up) : null;
    this.act.previewUpgrade(option?.stats ?? null);
  }

  // ---- panels ------------------------------------------------------------
  select(sel: { pad: number; tower: Tower | null } | null): void { this.selected = sel; this.panelKey = ''; if (!sel) this.panel.hidden = true; }

  private renderPanel(g: Game): void {
    const sel = this.selected;
    if (!sel) return;
    const t = sel.tower;
    const key = t ? `t${t.id}/${t.level}` : `p${sel.pad}`;
    if (key !== this.panelKey) {
      if (t && this.panelKey.startsWith(`t${t.id}/`)) this.panelAt = performance.now(); // just upgraded
      this.panelKey = key;
      this.buildPanel(g, t);
    }
    // change the live elements in place: replacing a button between press and release would swallow the click
    for (const b of this.panel.querySelectorAll<HTMLElement>('[data-cost]')) {
      const off = String(g.gold < Number(b.dataset.cost));
      if (b.getAttribute('aria-disabled') !== off) b.setAttribute('aria-disabled', off);
    }
    if (t) { const k = el(this.panel, '.kills'); if (k.textContent !== String(t.kills)) k.textContent = String(t.kills); }
  }

  private buildPanel(g: Game, t: Tower | null): void {
    if (!t) {
      this.panel.className = 'panel build';
      this.panel.innerHTML = TOWER_KINDS.map((k, i) => {
        const s = TOWERS[k].levels[0];
        return `<button class="card ${k}" data-build="${k}" data-cost="${s.cost}"><kbd>${i + 1}</kbd><span class="ico">${TOWER_ICON[k]}</span><b>${s.name}</b><small>${TOWERS[k].summary}</small><span class="cost">${ICON.gold}${s.cost}</span></button>`;
      }).join('');
    } else {
      const s = t.stats;
      const options = g.upgradesOf(t);
      this.panel.className = `panel tower ${t.kind}`;
      this.panel.innerHTML = `<header><span class="ico">${TOWER_ICON[t.kind]}</span><div><b>${s.name}</b><small>第 ${t.level} 級　擊殺 <span class="kills"></span></small></div><button class="x" data-a="close" title="關閉">×</button></header>
        <dl>${statRows(s)}</dl>
        ${options.map((o, i) => `<button class="up" data-up="${o.branch ?? ''}" data-cost="${o.stats.cost}"><kbd>${i + 1}</kbd><div><b>${o.stats.name}</b><small>${o.stats.desc}</small></div><span class="cost">${ICON.gold}${o.stats.cost}</span></button>`).join('') || '<p class="max">已達最高等級</p>'}
        <button class="sell" data-sell><kbd>X</kbd>拆除，取回 ${g.sellValue(t)} 金幣</button>`;
    }
    this.panel.hidden = false;
  }

  placePanel(x: number, y: number): void {
    if (this.panel.hidden) return;
    const w = this.panel.offsetWidth;
    const h = this.panel.offsetHeight;
    const side = this.panel.classList.contains('tower');
    let px = side ? x + 70 : x - w / 2;
    let py = side ? y - h / 2 : y + 46;
    if (side && px + w > innerWidth - 12) px = x - w - 70;
    if (!side && py + h > innerHeight - 12) py = y - h - 80;
    px = Math.max(12, Math.min(innerWidth - w - 12, px));
    py = Math.max(76, Math.min(innerHeight - h - 12, py));
    // keep the wave button free: above its box if there is room, else beside it
    const next = el(this.root, '.next').getBoundingClientRect();
    if (next.width && px + w > next.left - 8 && py + h > next.top - 8) {
      if (next.top - 8 - h >= 76) py = next.top - 8 - h;
      else px = Math.max(12, next.left - 8 - w);
    }
    this.panel.style.transform = `translate(${Math.round(px)}px,${Math.round(py)}px)`;
  }

  // ---- per frame ---------------------------------------------------------
  update(g: Game, dt: number, speed: number, boss: Enemy | null): void {
    this.game = g;
    this.set('lives', String(g.lives));
    this.set('gold', String(Math.floor(g.gold)));
    this.set('wave', `${g.wave} / ${g.totalWaves}`);
    this.set('speed', `${speed}×`);
    const next = el(this.root, '.next');
    const more = g.wave < g.totalWaves;
    next.hidden = !more;
    if (more) {
      const waveKey = `${g.wave}`;
      if (this.last.nextWave !== waveKey) {
        this.last.nextWave = waveKey;
        const counts = new Map<EnemyKind, number>();
        for (const q of WAVES[g.wave].groups) counts.set(q.kind, (counts.get(q.kind) ?? 0) + q.count);
        el(next, '.next-list').innerHTML = [...counts].map(([k, n]) => `<span class="foe ${k}" title="${ENEMIES[k].name}：${ENEMIES[k].desc}">${ENEMY_ICON[k]}<b>${n}</b></span>`).join('');
      }
      const title = g.phase === 'ready' ? '開始第 1 波' : g.spawning ? `第 ${g.wave} 波進行中` : `迎戰第 ${g.wave + 1} 波`;
      const sub = g.phase === 'ready' ? '先蓋好塔再開始' : g.spawning ? '敵人全部出現後可提早叫下一波' : g.countdown !== null ? `${Math.ceil(g.countdown)} 秒後開始，提早可得 ${g.earlyBonus} 金` : `提早開始可得 ${g.earlyBonus} 金`;
      const off = String(!g.canCallWave);
      if (this.last.call !== title + sub + off) {
        this.last.call = title + sub + off;
        el(next, '.call-title').textContent = title;
        el(next, '.call-sub').textContent = sub;
        el(next, '.call').setAttribute('aria-disabled', off);
      }
    }
    this.bossBar.hidden = !boss;
    if (boss) { el(this.bossBar, '.boss-name').textContent = boss.def.name; el(this.bossBar, 'i').style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`; }
    this.renderPanel(g);
    this.toastTimer -= dt;
    const toast = el(this.root, '.toast');
    if (this.toastTimer <= 0) {
      const t = this.toasts.shift();
      if (t) {
        toast.className = `toast ${t.tone}`;
        toast.innerHTML = `<span class="ico">${t.icon}</span><div><b></b><small></small></div>`;
        el(toast, 'b').textContent = t.title;
        el(toast, 'small').textContent = t.text;
        toast.hidden = false;
        this.toastTimer = 4.2;
      } else toast.hidden = true;
    }
  }

  toast(title: string, text: string, icon = ICON.life, tone = ''): void { if (this.toasts.length > 1) this.toasts.shift(); // old news goes first
    this.toasts.push({ title, text, icon, tone }); }
  /** Forgets the news of the previous game. */
  reset(): void {
    this.toasts.length = 0;
    this.toastTimer = 0;
    el(this.root, '.toast').hidden = true;
    el(this.root, '.floaters').replaceChildren();
  }
  announceEnemy(kind: EnemyKind): void { this.toast(ENEMIES[kind].name, ENEMIES[kind].desc, ENEMY_ICON[kind], 'foe'); }

  float(text: string, x: number, y: number, cls: string): void {
    const box = el(this.root, '.floaters');
    if (box.childElementCount > 24) return;
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.addEventListener('animationend', () => s.remove());
    box.append(s);
  }
  pulse(key: 'lives' | 'gold'): void {
    const e = el(this.root, `[data-k="${key}"]`).parentElement!;
    e.classList.remove('pulse');
    void e.offsetWidth;
    e.classList.add('pulse');
  }
  setMuted(m: boolean): void { this.info.muted = m; el(this.root, '[data-a="mute"]').innerHTML = m ? ICON.mute : ICON.sound; }

  // ---- overlays ----------------------------------------------------------
  get overlayOpen(): boolean { return !this.overlay.hidden; }
  hideOverlay(): void { this.overlay.hidden = true; this.root.hidden = false; this.root.inert = false; }
  /** The controls behind an open sheet cannot be reached, not even with the Tab key. */
  private openOverlay(): void { this.overlay.hidden = false; this.root.inert = true; el(this.overlay, '.go').focus(); }

  loading(text: string): void { const e = this.overlay.querySelector('.go'); if (e) e.textContent = text; }

  private showIntro(): void {
    this.overlay.className = 'overlay intro';
    this.overlay.innerHTML = `<div class="sheet"><h1>殘燭墓園</h1><p class="lead">月夜裡，亡者從墓穴爬出，要撲滅最後一座聖火。<br>在道路兩旁築塔，撐過 10 波，擊敗死靈騎士。</p>
      <button class="go" data-a="start" aria-disabled="true">載入中…</button>
      <p class="gpu-note" hidden></p>
      <ul class="keys"><li><kbd>左鍵</kbd>選塔位、蓋塔、升級</li><li><kbd>右鍵拖曳</kbd>旋轉視角</li><li><kbd>滾輪</kbd>縮放</li><li><kbd>W A S D</kbd>移動視角</li><li><kbd>空白鍵</kbd>暫停</li><li><kbd>F</kbd>加速</li><li><kbd>N</kbd>叫下一波</li></ul></div>`;
    if (!this.info.gpu.integrated) return;
    const note = el(this.overlay, '.gpu-note');
    note.textContent = `瀏覽器目前使用內建顯示卡（${this.info.gpu.name}）${this.info.quality === 'low' ? '，畫質為「低」' : ''}。電腦若有獨立顯示卡：到 Windows「設定 → 系統 → 顯示器 → 圖形」把 Chrome 設為「高效能」，再重新開啟 Chrome。`;
    note.hidden = false;
  }
  ready(): void { const b = el(this.overlay, '.go'); b.textContent = '點燃聖火'; b.setAttribute('aria-disabled', 'false'); b.focus(); }

  showPause(): void {
    const q = (k: QualityName, n: string) => `<button data-q="${k}" class="${this.info.quality === k ? 'on' : ''}">${n}</button>`;
    this.overlay.className = 'overlay';
    this.overlay.innerHTML = `<div class="sheet small"><h2>暫停</h2><button class="go" data-a="resume">繼續</button>
      <div class="row"><span>畫質</span><div class="seg">${q('high', '高')}${q('medium', '中')}${q('low', '低')}</div></div><p class="note">切換畫質會重新載入，這一局會重來。</p>
      <div class="row"><span>音量</span><input type="range" min="0" max="100" value="${Math.round(this.info.volume * 100)}" aria-label="音量"></div>
      <button class="ghost" data-a="restart">重新開始這一局</button><p class="note">顯示卡：<span class="gpu"></span>（${this.info.backend}）</p></div>`;
    el<HTMLInputElement>(this.overlay, 'input').addEventListener('input', (e) => { this.info.volume = Number((e.target as HTMLInputElement).value) / 100; this.act.volume(this.info.volume); });
    el(this.overlay, '.gpu').textContent = this.info.gpu.name || '不明';
    this.openOverlay();
  }

  showEnd(g: Game): void {
    const won = g.phase === 'won';
    const stars = !won ? 0 : g.lives >= RULES.lives * 0.9 ? 3 : g.lives >= RULES.lives * 0.5 ? 2 : 1;
    const m = Math.floor(g.time / 60);
    this.overlay.className = `overlay end ${won ? 'won' : 'lost'}`;
    this.overlay.innerHTML = `<div class="sheet small"><h2>${won ? '聖火長明' : '聖火熄滅'}</h2>${won ? `<div class="stars" aria-label="${stars} 顆星">${[1, 2, 3].map((i) => `<i class="${i <= stars ? 'on' : ''}">${ICON.life}</i>`).join('')}</div>` : `<p class="lead">亡者在第 ${g.wave} 波吞沒了墓園。</p>`}
      <dl><dt>剩餘生命</dt><dd>${g.lives} / ${RULES.lives}</dd><dt>擊殺</dt><dd>${g.kills}</dd><dt>時間</dt><dd>${m} 分 ${Math.floor(g.time % 60)} 秒</dd></dl><button class="go" data-a="restart">再來一局</button></div>`;
    this.openOverlay();
  }
}

function statRows(s: TowerStats): string {
  const rows: [string, string][] = [
    ['傷害', `${fmt(s.damage)} ${s.type === 'magic' ? '魔法' : '物理'}`], ['間隔', `${fmt(s.cooldown)} 秒`], ['射程', fmt(s.range)],
  ];
  if (s.chain) rows.push(['連鎖', `${s.chain} 個敵人，每跳 −${Math.round((1 - s.chainFalloff!) * 100)}%`]);
  if (s.splash) rows.push(['爆炸範圍', fmt(s.splash)]);
  if (s.pierce) rows.push(['無視護甲', `${s.pierce * 100}%`]);
  if (s.slow) rows.push(['減速', `${Math.round(s.slow * 100)}%`]);
  if (s.burnDps) rows.push(['燃燒', `每秒 ${s.burnDps}`]);
  if (s.stun) rows.push(['擊暈', `${s.stun} 秒`]);
  if (s.freezeEvery) rows.push(['冰凍', `每 ${s.freezeEvery} 發 ${s.freezeTime} 秒`]);
  return rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}
