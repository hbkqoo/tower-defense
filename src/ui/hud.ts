import type { Channel } from '../audio';
import { starsOf, unfinished, type Progress } from '../progress';
import { HERO_COLOR } from '../render/looks/heroes';
import type { Gpu, QualityName } from '../render/quality';
import {
  BRANCHES, COMBOS, DIFFICULTIES, ENEMIES, FEATS, SKILLS, SKILL_IDS, TARGETINGS, TOWERS, TOWER_KINDS, WALL, WALLS, combosOf, isSkillPair, FIRST_SKILLS, type Branch, type ComboId, type Difficulty, type EnemyDef, type EnemyId, type Mode, type SkillId, type SkillPair, type Targeting, type TowerKind, type TowerStats, type WallStats,
} from '../sim/config';
import type { Enemy, Game, Tower } from '../sim/game';
import { FIRST_HERO, HERO, HEROES, HERO_IDS, isHero, type HeroId } from '../sim/heroes';
import { LEVELS, LEVEL_IDS, type LevelId } from '../sim/levels';
import type { LootId } from '../sim/loot';
import type { Barricade } from '../sim/walls';
import { store } from '../storage';
import { ICON, SKILL_ICON, TOWER_ICON, face } from './icons';
import { lootCards, lootList, lootRow } from './loot';

export interface HudActions {
  choose(level: LevelId): void; start(difficulty: Difficulty, mode: Mode, skills: SkillPair, hero: HeroId): void; resume(): void; title(): void; next(): void;
  callWave(): void; build(pad: number, kind: TowerKind): void; upgrade(t: Tower, b: Branch): void; sell(t: Tower): void; target(t: Tower, m: Targeting): void; rally(t: Tower): void; /** says where the hero is to go */ order(): void; /** his great blow */ ult(): void; skill(id: SkillId): void; loot(id: LootId): void;
  preview(kind: TowerKind | null): void; /** how far it would reach */ previewUpgrade(range: number | null): void;
  placeWall(): void; upgradeWall(w: Barricade, b: Branch): void; repairWall(w: Barricade): void; sellWall(w: Barricade): void;
  close(): void; pause(): void; speed(): void; mute(): void; restart(): void; quality(q: QualityName): void; volume(channel: Channel, v: number): void;
  /** the player has just been told about this combo */
  told(id: ComboId): void;
}
/** What a panel is open for: a place for a tower, a tower, a barricade, or a place on the road for one. */
export interface Selection { pad: number; tower: Tower | null; wall?: Barricade; site?: { x: number; z: number } }
export interface HudInfo { backend: string; gpu: Gpu; quality: QualityName; volume: Record<Channel, number>; muted: boolean }

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T => {
  const e = root.querySelector<T>(sel);
  if (!e) throw new Error(`missing element ${sel}`);
  return e;
};
const fmt = (n: number) => String(Number(n.toFixed(2)));
const pct = (n: number) => `${Math.round(n * 100)}%`;
const clock = (s: number) => `${Math.floor(s / 60)} 分 ${Math.floor(s % 60)} 秒`;
const stars = (n: number) => `<span class="stars" role="img" aria-label="${n} 顆星">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">${ICON.life}</i>`).join('')}</span>`;
const TARGETING: Record<Targeting, [name: string, desc: string]> = { first: ['最前', '先打最接近聖火的敵人'], strong: ['最強', '先打血量最高的敵人'], mage: ['法師優先', '先打死靈法師，沒有時打最前面的敵人'] };
/** the colour of a hero, for the page */
const tint = (id: HeroId): string => `#${HERO_COLOR[id].toString(16).padStart(6, '0')}`;
const DIFFICULTY_IDS = Object.keys(DIFFICULTIES) as Difficulty[];

export class Hud {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly bossBar: HTMLElement;
  private readonly overlay: HTMLElement;
  private panelKey = '';
  private panelAt = 0;
  private toastTimer = 0;
  private heraldTimer = 0;
  /** The lord whose name was up when the finds covered it: it is shown again after the choice. */
  private unseen: EnemyDef | null = null;
  private lord: EnemyDef | null = null;
  /** foe, combo: something that is told only once and does not make room for later news */
  private toasts: { title: string; text: string; icon: string; tone: string; foe?: string; combo?: ComboId }[] = [];
  private last: Record<string, string> = {};
  private game: Game | null = null;
  private selected: Selection | null = null;
  /** the window width for which the description of the towers has its height */
  private aboutFor = 0;
  /** touch: the tower that was tapped once and is built with the next tap */
  private armed: TowerKind | null = null;
  // what is chosen on the title
  private level: LevelId = 1;
  private difficulty: Difficulty = store.get('td.difficulty') === 'hard' ? 'hard' : 'normal';
  private mode: Mode = 'campaign';
  private hero: HeroId = readHero();
  private skills: SkillPair = readSkills();
  /** which of the two makes room for the next choice: the one that was chosen longer ago */
  private older: 0 | 1 = 0;
  private loaded = false;

  constructor(host: HTMLElement, private readonly act: HudActions, private readonly info: HudInfo, private readonly progress: Progress) {
    host.innerHTML = `
    <div class="hud" hidden>
      <div class="top">
        <div class="plate stats"><span class="stat life" title="聖火生命：歸零就輸">${ICON.life}<b data-k="lives"></b></span><span class="stat gold" title="金幣">${ICON.gold}<b data-k="gold"></b></span></div>
        <div class="plate wave"><small data-k="place"></small><b data-k="wave"></b></div>
        <div class="plate tools">
          <button data-a="pause" title="暫停（空白鍵）">${ICON.pause}</button><button data-a="speed" class="speed" title="遊戲速度（F）"><span data-k="speed">1×</span></button>
          <button data-a="mute" title="靜音（M）">${ICON.sound}</button><button data-a="menu" title="選單（Esc）">${ICON.menu}</button>
        </div>
        <button class="boons" data-a="menu" title="這一局的戰利品" hidden></button>
      </div>
      <div class="boss" hidden><div class="boss-name"></div><div class="boss-track"><i></i><s></s></div><div class="feat" hidden><b></b><span></span><div class="feat-track"><i></i></div><div class="feat-track break"><s></s></div></div></div>
      <div class="herald" aria-hidden="true" hidden><small></small><b></b></div>
      <div class="toast" role="status" hidden></div>
      <div class="aim plate" hidden><span class="fine">點選<i class="aim-what"></i><small>右鍵或 Esc 取消</small></span><span class="coarse">按住拖到<i class="aim-what"></i>再放開<small class="aim-off">再點一次技能鈕取消</small></span></div>
      <div class="skills"><button class="hero" data-a="order"><span class="hero-face"></span><b class="hero-t"></b><span class="hero-lv"></span><kbd>C</kbd></button><button class="skill ult" data-a="ult"><span class="skill-ico">${ICON.ult}</span><b class="skill-t"></b><kbd>V</kbd></button><div class="skill-pair"></div></div>
      <div class="next plate">
        <div class="next-list"></div>
        <button class="call" data-a="call"><span class="call-title"></span><span class="call-sub"></span></button>
      </div>
      <div class="help"><span class="fine">左鍵 選塔位、放路障　右鍵 派英雄　右鍵拖曳 旋轉　滾輪 縮放　WASD 移動</span><span class="coarse">點一下 選塔位、放路障　單指 旋轉　雙指 縮放</span></div>
      <div class="floaters"></div>
      <div class="panel" hidden></div>
      <div class="loot" hidden></div>
    </div>
    <div class="overlay" data-k="overlay"></div>`;
    this.root = el(host, '.hud');
    this.panel = el(host, '.panel');
    this.bossBar = el(host, '.boss');
    this.overlay = el(host, '.overlay');
    host.addEventListener('click', (e) => this.onClick(e));
    this.panel.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') this.onHover(e); });
    this.panel.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { act.preview(null); act.previewUpgrade(null); this.describe(null); } });
    this.panel.addEventListener('focusin', (e) => this.onHover(e));
    const next = el(this.root, '.next');
    new ResizeObserver(() => this.root.style.setProperty('--next', `${next.offsetHeight}px`)).observe(next);
    this.showTitle(1);
  }

  private set(key: string, value: string): void {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el(this.root, `[data-k="${key}"]`).textContent = value;
  }

  // ---- input -------------------------------------------------------------
  private onClick(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-build],[data-up],[data-sell],[data-q],[data-target],[data-rally],[data-level],[data-difficulty],[data-mode],[data-foe],[data-skill],[data-pick],[data-hero],[data-loot],[data-wall],[data-fix]');
    if (!b) return;
    const d = b.dataset;
    if (d.build && this.selected) {
      const kind = d.build as TowerKind;
      if ((e as PointerEvent).pointerType === 'touch' && this.armed !== kind) { this.armed = kind; this.act.preview(kind); this.describe(kind); return; }
      if (b.getAttribute('aria-disabled') !== 'true') this.act.build(this.selected.pad, kind);
      return;
    }
    if (b.getAttribute('aria-disabled') === 'true') return;
    // after an upgrade other buttons lie under the pointer: a double click must not buy a branch or sell the tower as well
    const again = e.detail > 1 || performance.now() - this.panelAt < 350;
    const t = this.selected?.tower, w = this.selected?.wall;
    if (d.wall !== undefined) { if (!again) this.act.placeWall(); return; }
    if (d.fix !== undefined && w) { if (!again) this.act.repairWall(w); return; }
    if (d.up !== undefined && w) { if (!again) this.act.upgradeWall(w, d.up as Branch); return; }
    if (d.sell !== undefined && w) { if (!again) this.act.sellWall(w); return; }
    if (d.up !== undefined && t) { if (!again) this.act.upgrade(t, d.up as Branch); return; }
    if (d.sell !== undefined && t) { if (!again) this.act.sell(t); return; }
    if (d.rally !== undefined && t) { this.act.rally(t); return; }
    if (d.target && t) { this.act.target(t, d.target as Targeting); return; }
    if (d.sure && !d.asked) { d.asked = '1'; b.textContent = d.sure; b.classList.add('asked'); return; }
    if (d.q) { if (d.q !== this.info.quality) this.act.quality(d.q as QualityName); return; }
    if (d.foe) { this.toasts = this.toasts.filter((x) => x.foe !== d.foe); this.announceEnemy(d.foe as EnemyId, true); return; }
    if (d.skill) { this.act.skill(d.skill as SkillId); return; }
    if (d.pick) { this.pick(d.pick as SkillId); return; }
    if (d.hero) { this.hero = d.hero as HeroId; store.set('td.hero', this.hero); this.renderTitle(); return; }
    if (d.loot) { if (this.lootReady) this.act.loot(d.loot as LootId); return; }
    if (d.level) { this.act.choose(Number(d.level) as LevelId); return; }
    if (d.difficulty) { this.difficulty = d.difficulty as Difficulty; store.set('td.difficulty', this.difficulty); this.renderTitle(); return; }
    if (d.mode) { this.mode = d.mode as Mode; this.renderTitle(); return; }
    switch (d.a) {
      case 'start': this.act.start(this.difficulty, this.mode, this.skills, this.hero); break;
      case 'order': this.act.order(); break;
      case 'ult': this.act.ult(); break;
      case 'continue': this.act.resume(); break;
      case 'title': this.act.title(); break;
      case 'next-level': this.act.next(); break;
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
    const kind = (b?.dataset.build as TowerKind | undefined) ?? null;
    this.act.preview(kind);
    this.describe(kind);
    const t = this.selected?.tower;
    const w = this.selected?.wall, up = b?.dataset.up;
    const reach = up === undefined ? null : t ? this.game?.upgradesOf(t).find((o) => o.branch === up)?.stats.range : w ? this.game?.walls.upgradesOf(w).find((o) => o.branch === up)?.stats.radius : null;
    this.act.previewUpgrade(reach ?? null);
  }

  // ---- panels ------------------------------------------------------------
  select(sel: Selection | null): void { this.selected = sel; this.panelKey = ''; this.armed = null; if (!sel) this.panel.hidden = true; }

  private renderPanel(g: Game): void {
    const sel = this.selected;
    if (!sel) return;
    if (sel.wall) { this.renderWall(g, sel.wall); return; }
    if (sel.site) { this.renderSite(g, sel.site); return; }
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
    if (!t) return;
    const k = el(this.panel, '.kills');
    if (k.textContent !== String(t.kills)) k.textContent = String(t.kills);
    const h = el(this.panel, '.haste');
    const haste = g.hasteOf(t) ? `　攻速 +${pct(g.hasteOf(t))}` : '';
    if (h.textContent !== haste) h.textContent = haste;
    if (t.stats.soldiers) this.showMen(g, t);
    for (const b of this.panel.querySelectorAll<HTMLElement>('[data-target]')) { const on = b.dataset.target === t.targeting; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }

  /** A place on the road: what can stand there, or why nothing can. */
  private renderSite(g: Game, { x, z }: { x: number; z: number }): void {
    const s = WALLS.base;
    if (this.panelKey !== 'site') {
      this.panelKey = 'site';
      this.panel.className = 'panel tower wall';
      this.panel.innerHTML = `<header><span class="ico">${ICON.wall}</span><div><b>路障</b><small>最多同時 ${WALL.max} 個</small></div><button class="x" data-a="close" title="關閉">×</button></header>
        <button class="up" data-wall><kbd>1</kbd><div><b>${s.name}</b><small>${s.desc}生命 ${s.hp}，放好後可以升級。</small></div><span class="cost">${ICON.gold}${s.cost}</span></button><p class="why" role="status"></p>`;
      this.panel.hidden = false;
    }
    const spot = g.walls.spot(x, z), wait = Math.ceil(g.walls.wait);
    const why = !spot || spot.trouble === 'near' ? '離另一個路障太近' : spot.trouble === 'full' ? (wait ? `備料中，再 ${wait} 秒` : `已經有 ${WALL.max} 個路障`) : g.gold < s.cost ? '金幣不夠' : '';
    const p = el(this.panel, '.why'), off = String(!!why), b = el(this.panel, '[data-wall]');
    if (p.textContent !== why) p.textContent = why;
    if (b.getAttribute('aria-disabled') !== off) b.setAttribute('aria-disabled', off);
  }

  private renderWall(g: Game, w: Barricade): void {
    const key = `w${w.id}/${w.level}`, s = w.stats, rebuilt = key !== this.panelKey;
    if (rebuilt) {
      if (this.panelKey.startsWith(`w${w.id}/`)) this.panelAt = performance.now(); // just upgraded
      this.panelKey = key;
      const options = g.walls.upgradesOf(w);
      this.panel.className = 'panel tower wall';
      this.panel.innerHTML = `<header><span class="ico">${ICON.wall}</span><div><b>${s.name}</b><small>路障　第 ${w.level} 級</small></div><button class="x" data-a="close" title="關閉">×</button></header>
        <dl>${wallRows(s)}</dl>
        <div class="target squad"><div class="men" role="img"><i><b></b></i></div><button class="rally" data-fix title="修好它（Z）">${ICON.mend}<span></span><kbd>Z</kbd></button></div>
        ${options.length > 1 ? '<p class="choose">三條路線選一條，之後不能更換</p>' : ''}${options.map((o, i) => `<button class="up" data-up="${o.branch}" data-cost="${o.stats.cost}"><kbd>${i + 1}</kbd><div><b>${o.stats.name}${options.length > 1 ? `<i>→ ${WALLS.paths[o.branch][1].name}</i>` : ''}</b><small>生命 ${s.hp} → ${o.stats.hp}。${o.stats.desc}</small></div><span class="cost">${ICON.gold}${o.stats.cost}</span></button>`).join('') || '<p class="max">已達最高等級</p>'}
        <button class="sell" data-sell><kbd>X</kbd><span class="wide"></span><span class="tight"></span></button>`;
      this.panel.hidden = false;
    }
    for (const b of this.panel.querySelectorAll<HTMLElement>('[data-cost]')) {
      const off = String(g.gold < Number(b.dataset.cost));
      if (b.getAttribute('aria-disabled') !== off) b.setAttribute('aria-disabled', off);
    }
    const cost = g.walls.repairCost(w), whole = w.hp >= s.hp, value = g.wallValue(w), life = Math.max(1, Math.ceil(w.hp));
    const now = [life, cost, value, g.walls.canRepair(w), g.gold >= cost].join();
    if (rebuilt) this.panel.dataset.now = '';
    if (this.panel.dataset.now === `${key} ${now}`) return;
    this.panel.dataset.now = `${key} ${now}`;
    el(this.panel, '.men').setAttribute('aria-label', `生命 ${life} / ${s.hp}`);
    el(this.panel, '.men b').style.width = `${(w.hp / s.hp) * 100}%`;
    el(this.panel, '.life').textContent = `${life} / ${s.hp}`;
    el(this.panel, '[data-fix] span').textContent = whole ? '完好' : g.walls.canRepair(w) ? `修理 ${cost}` : '戰鬥中';
    el(this.panel, '[data-fix]').setAttribute('aria-disabled', String(!g.walls.canRepair(w) || g.gold < cost));
    el(this.panel, '.sell .wide').textContent = `拆除，取回 ${value} 金幣`;
    el(this.panel, '.sell .tight').textContent = `拆除 +${value}`;
  }

  /** How the soldiers are: a bar for each, or how long until the next one comes. */
  private showMen(g: Game, t: Tower): void {
    const men = g.squads.of(t);
    const text = men.map((s) => (s.state === 'down' ? `${Math.ceil(s.t)} 秒` : `${Math.ceil((s.hp / t.stats.hp!) * 20) * 5}%`));
    const now = text.join();
    const box = el(this.panel, '.men');
    if (box.dataset.now === now) return;
    box.dataset.now = now;
    box.setAttribute('aria-label', `士兵：${men.map((s, i) => (s.state === 'down' ? `${text[i]}後補員` : `生命 ${text[i]}`)).join('、')}`);
    box.innerHTML = men.map((s, i) => (s.state === 'down' ? `<i class="down">${Math.ceil(s.t)}</i>` : `<i><b style="width:${text[i]}"></b></i>`)).join('');
  }

  private buildPanel(g: Game, t: Tower | null): void {
    if (!t) {
      this.panel.className = 'panel build';
      this.panel.innerHTML = `<div class="cards">${TOWER_KINDS.map((k, i) => {
        const s = g.baseOf(k);
        return `<button class="card ${k}" data-build="${k}" data-cost="${s.cost}"><kbd>${i < 10 ? (i + 1) % 10 : '−'}</kbd><span class="ico">${TOWER_ICON[k]}</span><b>${s.name}</b><span class="cost">${ICON.gold}${s.cost}</span></button>`;
      }).join('')}</div><div class="about"></div>`;
      this.aboutFor = 0;
      this.describe(null);
    } else {
      const s = t.stats;
      const options = g.upgradesOf(t);
      this.panel.className = `panel tower ${t.kind}`;
      this.panel.innerHTML = `<header><span class="ico">${TOWER_ICON[t.kind]}</span><div><b>${s.name}</b><small>第 ${t.level} 級　擊殺 <span class="kills"></span><span class="haste"></span></small></div><button class="x" data-a="close" title="關閉">×</button></header>
        <dl>${statRows(s)}</dl>
        ${comboRow(t.kind, s)}
        ${s.soldiers ? `<div class="target squad"><div class="men" role="img"></div><button class="rally" data-rally title="改變士兵守的路段（T）">${ICON.rally}集結點<kbd>T</kbd></button></div>` : s.attack === 'aura' ? '' : `<div class="target"><span>目標</span><div class="seg">${TARGETINGS.map((m) => `<button data-target="${m}" title="${TARGETING[m][1]}">${TARGETING[m][0]}</button>`).join('')}</div></div>`}
        ${options.length > 1 ? '<p class="choose">三條路線選一條，之後不能更換</p>' : ''}${options.map((o, i) => `<button class="up" data-up="${o.branch}" data-cost="${o.stats.cost}"><kbd>${i + 1}</kbd><div><b>${o.stats.name}${options.length > 1 ? `<i>→ ${TOWERS[t.kind].paths[o.branch][1].name}</i>` : ''}</b><small>${o.stats.desc}${gained(t, o.stats)}</small></div><span class="cost">${ICON.gold}${o.stats.cost}</span></button>`).join('') || '<p class="max">已達最高等級</p>'}
        <button class="sell" data-sell><kbd>X</kbd><span class="wide">拆除，取回 ${g.sellValue(t)} 金幣</span><span class="tight">拆除 +${g.sellValue(t)}</span></button>`;
    }
    this.panel.hidden = false;
  }

  /** As tall as the longest description from the start: were it to grow under the pointer, the panel would jump and the click go wrong. */
  private reserveAbout(): void {
    const box = this.panel.querySelector<HTMLElement>('.about');
    if (!box || this.aboutFor === innerWidth) return;
    this.aboutFor = innerWidth;
    box.style.minHeight = '';
    const now = box.innerHTML;
    const tallest = Math.max(...TOWER_KINDS.map((k) => { box.innerHTML = about(k, this.game!); return box.getBoundingClientRect().height; }));
    box.innerHTML = now;
    box.style.minHeight = `${Math.ceil(tallest)}px`;
  }
  /** The lines below the towers. */
  private describe(kind: TowerKind | null): void {
    const box = this.panel.querySelector('.about');
    if (!box) return;
    for (const c of this.panel.querySelectorAll<HTMLElement>('.card')) c.classList.toggle('armed', c.dataset.build === this.armed);
    if (!kind) { box.innerHTML = '<span class="fine">把游標移到塔上看說明</span><span class="coarse">點一下看說明，再點一次建造</span>'; return; }
    box.innerHTML = about(kind, this.game!);
  }

  /** x, y: a little above the place it belongs to; ground: where that place is */
  placePanel(x: number, y: number, ground: number): void {
    if (this.panel.hidden) return;
    this.reserveAbout();
    const w = this.panel.offsetWidth;
    const h = this.panel.offsetHeight;
    const side = this.panel.classList.contains('tower');
    if (innerWidth <= 620 || innerHeight <= 480) { // phones: along an edge, on the other side of what it belongs to
      const top = el(this.root, '.tools').getBoundingClientRect().bottom + 8;
      const upright = innerHeight > innerWidth;
      const left = upright ? (innerWidth - w) / 2 : x < innerWidth / 2 ? innerWidth - w - 8 : 8;
      const r = (ground - y) * 1.15; // about as far as the place reaches up and down on the screen
      const below = innerHeight - h - 8 - (ground + r);
      this.panel.style.transform = `translate(${Math.round(left)}px,${Math.round(upright && (below > 0 || below >= ground - r - (top + h)) ? innerHeight - h - 8 : top)}px)`;
      return;
    }
    let px = side ? x + 70 : x - w / 2;
    let py = side ? y - h / 2 : y + 46;
    if (side && px + w > innerWidth - 12) px = x - w - 70;
    if (!side && py + h > innerHeight - 12) py = y - h - 80;
    px = Math.max(12, Math.min(innerWidth - w - 12, px));
    py = Math.max(76, Math.min(innerHeight - h - 12, py));
    // keep the wave button and the skills free: above them if there is room, else on the other side of the tower, else beside them
    const boxes = ['.next', '.skills'].map((q) => el(this.root, q).getBoundingClientRect()).filter((b) => b.width);
    const hit = (l: number, t: number) => boxes.filter((b) => l + w > b.left - 8 && t + h > b.top - 8);
    if (hit(px, py).length) {
      const high = Math.min(...hit(px, innerHeight).map((b) => b.top)) - 8 - h;
      const other = Math.max(12, x - w - 70);
      if (high >= 76) py = high;
      else if (side && other + w <= x - 40 && !hit(other, py).length) px = other;
      else px = Math.max(12, Math.min(...boxes.map((b) => b.left)) - 8 - w);
    }
    this.panel.style.transform = `translate(${Math.round(px)}px,${Math.round(py)}px)`;
  }

  // ---- per frame ---------------------------------------------------------
  /** A new game, or an old one that goes on. */
  begin(g: Game): void {
    this.reset();
    this.game = g;
    el(this.bossBar, '.boss-track').querySelectorAll('em').forEach((m) => m.remove());
  }

  update(g: Game, dt: number, speed: number, boss: Enemy | null, aiming: SkillId | 'rally' | 'hero' | null): void {
    this.game = g;
    this.set('lives', String(g.lives));
    this.set('gold', String(Math.floor(g.gold)));
    this.set('place', `${g.level.name}・${g.mode === 'endless' ? '無盡・' : ''}${DIFFICULTIES[g.difficulty].name}`);
    this.set('wave', g.mode === 'endless' ? (g.wave ? `第 ${g.wave} 波` : '準備中') : `${g.wave} / ${g.totalWaves}`);
    this.set('speed', `${speed}×`);
    this.updateNext(g);
    this.updateHero(g, aiming === 'hero');
    this.updateSkills(g, aiming);
    this.updateLoot(g);
    this.bossBar.hidden = !boss;
    if (boss) {
      if (this.last.boss !== String(boss.id)) {
        this.last.boss = String(boss.id);
        el(this.bossBar, '.boss-name').textContent = boss.def.name;
        this.bossBar.querySelectorAll('em').forEach((m) => m.remove());
        for (const p of boss.def.boss!.phases) { const mark = document.createElement('em'); mark.style.left = `${p * 100}%`; el(this.bossBar, '.boss-track').append(mark); }
      }
      el(this.bossBar, '.boss-track i').style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
      el(this.bossBar, '.boss-track s').style.width = `${boss.maxShield ? (boss.shield / boss.maxShield) * 100 : 0}%`;
      this.updateFeat(boss, g.enemies.find((e) => e.lord === boss && !e.dead));
    }
    this.lower();
    this.renderPanel(g);
    if (g.offer) { if (this.heraldTimer > 0) this.unseen = this.lord; }
    else if (this.unseen) { this.herald(this.unseen); this.unseen = null; }
    else if (this.heraldTimer > 0 && (this.heraldTimer -= dt) <= 0) el(this.root, '.herald').hidden = true;
    this.toastTimer -= dt;
    const toast = el(this.root, '.toast');
    // phones hide the messages while a panel is open: what cannot be seen waits
    if (this.toastTimer <= 0 && !(this.toasts.length && getComputedStyle(toast).visibility === 'hidden')) {
      const t = this.toasts.shift();
      if (t) {
        if (t.combo) this.act.told(t.combo);
        toast.className = `toast ${t.tone}`;
        toast.innerHTML = `<span class="ico">${t.icon}</span><div><b></b><small></small></div>`;
        el(toast, 'b').textContent = t.title;
        el(toast, 'small').textContent = t.text;
        toast.hidden = false;
        this.toastTimer = this.toasts.length ? 3 : 4.2;
      } else toast.hidden = true;
    }
  }

  /** What the lord is about to do, what helps against it, and how much time is left; for the slash also how close he is to being interrupted. What he has conjured up counts as long as it stands. */
  private updateFeat({ feat, maxHp }: Enemy, conjured?: Enemy): void {
    const box = el(this.bossBar, '.feat');
    const id = feat?.id ?? (conjured?.def.id === 'totem' ? 'mire' : conjured?.def.id === 'jack' ? 'split' : null);
    box.hidden = !id;
    if (!id) { delete this.last.feat; return; }
    if (this.last.feat !== id) {
      this.last.feat = id;
      el(box, 'b').textContent = FEATS[id].name;
      el(box, 'span').textContent = FEATS[id].tip;
      box.className = `feat ${id}`;
    }
    const width = (part: string, share: number) => { el(box, part).style.width = `${Math.min(1, Math.max(0, share)) * 100}%`; };
    width('i', feat ? feat.t / feat.total : conjured!.life / FEATS[id as 'mire' | 'split'].life);
    width('s', feat?.id === 'slash' ? feat.hurt / (maxHp * FEATS.slash.break) : 0);
  }

  /** The words for aiming stand below whatever is said about a lord. */
  private lower(): void {
    const aim = el(this.root, '.aim');
    if (!aim.hidden) aim.style.top = this.bossBar.hidden ? '' : `${this.bossBar.getBoundingClientRect().bottom + 8}px`;
  }

  /** Where the bar of the lord ends: words over his head stay below it. */
  brow(): number { return this.bossBar.hidden ? 0 : this.bossBar.getBoundingClientRect().bottom + 44; }

  /** The name of a lord, large, at the moment he appears. */
  herald(def: EnemyDef): void {
    const box = el(this.root, '.herald');
    const [title, name] = def.name.split(' ');
    el(box, 'small').textContent = title;
    el(box, 'b').textContent = name;
    box.hidden = true;
    void box.offsetWidth; // starts the animation again
    box.hidden = false;
    this.heraldTimer = 3.4;
    this.lord = def;
  }

  private updateNext(g: Game): void {
    const next = el(this.root, '.next');
    const wave = g.nextWave;
    next.hidden = !wave;
    if (!wave) return;
    if (this.last.nextWave !== String(g.wave)) {
      this.last.nextWave = String(g.wave);
      const counts = new Map<EnemyId, number>();
      for (const q of wave.groups) counts.set(q.enemy, (counts.get(q.enemy) ?? 0) + q.count);
      el(next, '.next-list').innerHTML = [...counts].map(([id, n]) => `<button class="foe" data-foe="${id}" title="${ENEMIES[id].name}：${ENEMIES[id].desc}">${face(id)}<b>${n}</b></button>`).join('');
    }
    const title = g.phase === 'ready' ? '開始第 1 波' : g.spawning ? `第 ${g.wave} 波進行中` : `迎戰第 ${g.wave + 1} 波`;
    const sub = g.phase === 'ready' ? '先蓋好塔再開始' : g.spawning ? '敵人全部出現後可提早叫下一波' : g.countdown !== null ? `${Math.ceil(g.countdown)} 秒後開始，提早可得 ${g.earlyBonus} 金` : `提早開始可得 ${g.earlyBonus} 金`;
    const off = String(!g.canCallWave);
    if (this.last.call === title + sub + off) return;
    this.last.call = title + sub + off;
    el(next, '.call-title').textContent = title;
    el(next, '.call-sub').textContent = sub;
    el(next, '.call').setAttribute('aria-disabled', off);
  }

  /** What stands for him in messages. */
  portrait(id: HeroId): string { return face(id); }
  /** His portrait with the life around it and the level below, and the button for his great blow. */
  private updateHero(g: Game, aiming: boolean): void {
    const h = g.hero;
    const him = el(this.root, '.hero'), ult = el(this.root, '.ult');
    this.on('hero', h ? h.id : '-', () => {
      him.hidden = ult.hidden = !h;
      if (!h) return;
      el(him, '.hero-face').innerHTML = face(h.id);
      him.title = `${h.def.name}：${h.def.desc}按 C 或點頭像，再點路面派英雄過去；也可以直接用右鍵點路面。`;
      ult.title = `${h.def.ult.name}（V）：${h.def.ult.desc}每 ${h.def.ult.cooldown} 秒一次。`;
      for (const b of [him, ult]) b.style.setProperty('--h', tint(h.id));
    });
    if (!h) return;
    const down = h.state === 'down', life = Math.ceil((h.hp / h.maxHp) * 50) * 2, before = h.level > 1 ? HERO.steps[h.level - 2] : 0;
    const xp = h.next === null ? 100 : Math.floor(((h.xp - before) / (h.next - before)) * 20) * 5;
    this.on('heroNow', `${down ? Math.ceil(h.t) : -life}/${h.level}/${xp}/${aiming}`, () => {
      him.style.setProperty('--life', `${down ? 0 : life}%`);
      him.style.setProperty('--xp', `${xp}%`);
      him.classList.toggle('low', !down && life < 35);
      him.classList.toggle('down', down);
      him.classList.toggle('aiming', aiming);
      el(him, '.hero-t').textContent = down ? String(Math.ceil(h.t)) : '';
      el(him, '.hero-lv').textContent = `${h.level} 級`;
      him.setAttribute('aria-label', `${h.def.name}，第 ${h.level} 級，${down ? `${Math.ceil(h.t)} 秒後復活` : `生命 ${life}%`}。派往別的地方`);
    });
    const wait = Math.ceil(h.wait), works = h.act > 0;
    this.on('ult', `${wait}/${works}/${h.canUlt}`, () => {
      ult.style.setProperty('--left', String(Math.min(1, wait / h.def.ult.cooldown)));
      ult.setAttribute('aria-disabled', String(!h.canUlt));
      ult.setAttribute('aria-label', wait ? `${h.def.ult.name}，還要 ${wait} 秒` : h.def.ult.name);
      ult.classList.toggle('works', works);
      ult.classList.toggle('full', h.canUlt);
      el(ult, '.skill-t').textContent = wait ? String(wait) : '';
    });
  }

  private updateSkills(g: Game, aiming: SkillId | 'rally' | 'hero' | null): void {
    const box = el(this.root, '.skill-pair');
    this.on('skills', `${g.skills.join()}/${g.has('hourglass')}`, () => {
      box.innerHTML = g.skills.map((id, i) => `<button class="skill ${id}" data-skill="${id}" title="${SKILLS[id].name}（${KEYS[i]}）：${SKILLS[id].desc}每 ${fmt(g.cooldownOf(id))} 秒一次。"><span class="skill-ico">${SKILL_ICON[id]}</span><b class="skill-t"></b><kbd>${KEYS[i]}</kbd></button>`).join('');
      for (const id of SKILL_IDS) delete this.last[id];
    });
    for (const id of g.skills) {
      const wait = Math.ceil(g.waits[id]);
      const works = (id === 'drum' && g.drumT > 0) || (id === 'guard' && g.guards.length > 0);
      this.on(id, `${wait}/${aiming === id}/${g.canUse(id)}/${works}`, () => {
        const b = el(box, `[data-skill="${id}"]`);
        b.style.setProperty('--left', String(Math.min(1, wait / g.cooldownOf(id))));
        b.setAttribute('aria-disabled', String(!g.canUse(id)));
        b.setAttribute('aria-label', wait ? `${SKILLS[id].name}，還要 ${wait} 秒` : SKILLS[id].name);
        b.classList.toggle('aiming', aiming === id);
        b.classList.toggle('works', works);
        el(b, '.skill-t').textContent = wait ? String(wait) : '';
      });
    }
    this.on('aim', aiming ?? '', () => {
      el(this.root, '.aim').hidden = !aiming;
      const what = aiming === 'rally' ? '士兵要守的路段' : aiming === 'hero' ? '英雄要守的路段' : aiming === 'guard' ? '守衛要站的路段' : '要焚燒的地方';
      el(this.root, '.aim-off').textContent = aiming === 'rally' ? '點圈外取消' : aiming === 'hero' ? '再點一次英雄頭像取消' : '再點一次技能鈕取消';
      for (const s of this.root.querySelectorAll('.aim-what')) s.textContent = what;
    });
  }
  private lootAt = 0;
  /** The cards come up in the middle of the fight: a click that was meant for something else must not choose one. */
  get lootReady(): boolean { return performance.now() - this.lootAt > 600; }
  private updateLoot(g: Game): void {
    this.on('offer', g.offer ? `${g.loot.size}/${g.lives}/${g.offer.join()}` : '', () => {
      const box = el(this.root, '.loot');
      box.hidden = !g.offer;
      box.innerHTML = g.offer ? lootCards(g) : '';
      this.lootAt = performance.now();
    });
    this.on('boons', [...g.loot].join(), () => {
      const row = el(this.root, '.boons');
      row.hidden = !g.loot.size;
      row.innerHTML = lootRow(g.loot, 6);
    });
  }
  /** Changes something on the page only when it is different from the last time. */
  private on(key: string, value: string, change: () => void): void {
    if (this.last[key] === value) return;
    this.last[key] = value;
    change();
  }

  /** foe: news about this enemy that must not be pushed out by others */
  toast(title: string, text: string, icon = ICON.life, tone = '', foe?: EnemyId): void {
    const old = this.toasts.filter((x) => !x.foe && !x.combo);
    if (old.length > 1) this.toasts.splice(this.toasts.indexOf(old[0]), 1); // old news goes first
    const news = { title, text, icon, tone, foe };
    if (foe) this.toasts.unshift(news); else this.toasts.push(news); // a lord does not wait until everybody else has been introduced
  }
  /** Forgets everything about the previous game. */
  reset(): void {
    this.toasts.length = 0;
    this.toastTimer = this.heraldTimer = 0;
    this.unseen = null;
    el(this.root, '.herald').hidden = true;
    for (const k of ['nextWave', 'call', 'skills', 'aim', 'boss', 'feat', 'offer', 'boons', 'hero', 'heroNow', 'ult']) delete this.last[k];
    el(this.root, '.toast').hidden = true;
    el(this.root, '.aim').hidden = true;
    el(this.root, '.floaters').replaceChildren();
  }
  /** A kind of enemy that appears for the first time. That is told only once, so other news never pushes it out. */
  announceEnemy(id: EnemyId, now = false): void {
    const news = { title: ENEMIES[id].name, text: ENEMIES[id].desc, icon: face(id), tone: 'foe', foe: id };
    if (now) { this.toasts.unshift(news); this.toastTimer = 0; } else this.toasts.push(news);
  }

  /** Until the player has been told: act.told follows when it is on the screen. */
  announceCombo(id: ComboId): void {
    if (!this.toasts.some((t) => t.combo === id)) this.toasts.push({ title: `連攜：${COMBOS[id].name}`, text: COMBOS[id].desc, icon: ICON.link, tone: '', combo: id });
  }

  float(text: string, x: number, y: number, cls: string): void {
    const box = el(this.root, '.floaters');
    if (box.childElementCount > 24) return;
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    s.style.left = `${cls.startsWith('combo') ? Math.max(70, Math.min(innerWidth - 70, x)) : x}px`; // words are wide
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
  setMuted(m: boolean): void { this.info.muted = m; for (const part of [this.root, this.overlay]) part.querySelectorAll('[data-a="mute"]').forEach((b) => { b.innerHTML = m ? ICON.mute : ICON.sound; }); }

  // ---- overlays ----------------------------------------------------------
  get overlayOpen(): boolean { return !this.overlay.hidden; }
  hideOverlay(): void { this.overlay.hidden = true; this.root.hidden = false; this.root.inert = false; }
  /** The controls behind an open sheet cannot be reached, not even with the Tab key. */
  private openOverlay(): void { this.overlay.hidden = false; this.root.inert = true; el(this.overlay, '.go').focus(); }

  // ---- title: which map, how hard ----------------------------------------
  showTitle(level: LevelId): void {
    this.level = level;
    this.loaded = false;
    this.root.hidden = true;
    this.overlay.hidden = false;
    this.overlay.className = 'overlay intro';
    this.overlay.innerHTML = `<div class="sheet"><div class="side"><h1>殘燭墓園</h1><p class="lead">亡者要撲滅最後的聖火。在道路兩旁築塔，守住它。</p>
      <div class="resume-box"></div><div class="levels"></div><div class="options"></div><div class="showcase"></div></div><div class="side"><div class="party"></div><div class="kit"></div>
      <button class="go" data-a="start" aria-disabled="true">載入中…</button><p class="note replace" hidden>開始新的一局，會取代上次的進度。</p>
      <p class="gpu-note" hidden></p>
      <ul class="keys fine"><li><kbd>左鍵</kbd>選塔位、蓋塔；點路面放路障</li><li><kbd>右鍵</kbd>派英雄</li><li><kbd>右鍵拖曳</kbd>旋轉</li><li><kbd>滾輪</kbd>縮放</li><li><kbd>W A S D</kbd>移動</li><li><kbd>空白鍵</kbd>暫停</li><li><kbd>F</kbd>加速</li><li><kbd>N</kbd>下一波</li><li><kbd>G</kbd><kbd>H</kbd>技能</li><li><kbd>C</kbd><kbd>V</kbd>英雄、大招</li></ul>
      <p class="keys coarse">點一下選塔位　單指旋轉　雙指縮放與移動</p></div></div><button class="corner" data-a="mute" title="靜音（M）">${this.info.muted ? ICON.mute : ICON.sound}</button>`;
    this.renderTitle();
    if (!this.info.gpu.integrated) return;
    const note = el(this.overlay, '.gpu-note');
    note.textContent = `瀏覽器目前使用內建顯示卡（${this.info.gpu.name}）${this.info.quality === 'low' ? '，畫質為「低」' : ''}。電腦若有獨立顯示卡：到 Windows「設定 → 系統 → 顯示器 → 圖形」把 Chrome 設為「高效能」，再重新開啟 Chrome。`;
    note.hidden = false;
  }
  /** On the title: who is chosen, and the place on the screen that is left free for him. */
  showcase(): { id: HeroId; box: DOMRect } | null {
    const place = this.loaded && !this.overlay.hidden ? this.overlay.querySelector('.showcase') : null, box = place?.getBoundingClientRect();
    if (!box || box.height < 150 || box.width < 200) return null;
    this.overlay.style.setProperty('--x', `${box.left + box.width / 2}px`);
    this.overlay.style.setProperty('--y', `${box.top + box.height / 2}px`);
    return { id: this.hero, box };
  }
  choose(level: LevelId): void { this.level = level; this.renderTitle(); }
  private pick(id: SkillId): void {
    if (this.skills.includes(id)) return;
    this.skills = this.older === 0 ? [id, this.skills[1]] : [this.skills[0], id];
    this.older = this.older === 0 ? 1 : 0;
    store.set('td.skills', this.skills.join());
    this.renderTitle();
  }
  /** No map can be chosen: while the game starts, and while a saved game is brought back. */
  locked = true;
  lock(on: boolean): void {
    if (on === this.locked) return;
    this.locked = on;
    if (this.overlay.querySelector('.levels')) this.renderTitle();
  }

  private renderTitle(): void {
    const { progress: p, level } = this;
    if (!p.endlessUnlocked(level)) this.mode = 'campaign';
    const saved = unfinished.peek();
    const focus = document.activeElement instanceof HTMLElement && this.overlay.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    el(this.overlay, '.resume-box').innerHTML = saved ? `<button class="go continue" data-a="continue" aria-disabled="${!this.loaded}">繼續上次的戰鬥<small>${LEVELS[saved.level].name}・${saved.mode === 'endless' ? '無盡・' : ''}${DIFFICULTIES[saved.difficulty].name}</small></button>` : unfinished.outdated() ? '<p class="note">遊戲更新過，上次沒打完的那一局無法接續。成績都還在。</p>' : '';
    el(this.overlay, '.replace').hidden = !saved;
    el(this.overlay, '.levels').innerHTML = LEVEL_IDS.map((id) => {
      const on = id === level;
      const marks = DIFFICULTY_IDS.map((d) => { const b = p.best(id, d); return b ? `<span class="mark" title="${DIFFICULTIES[d].name}最佳：剩 ${b.lives} 點生命，${clock(b.time)}">${DIFFICULTIES[d].name}${stars(b.stars)}</span>` : ''; }).join('');
      return `<button class="level${on ? ' on' : ''}" data-level="${id}" aria-pressed="${on}" aria-disabled="${this.locked}"><span class="no">${id}</span><span class="what"><b>${LEVELS[id].name}</b><small>${on ? LEVELS[id].hint : `魔王：${ENEMIES[LEVELS[id].boss].name}`}</small></span><span class="marks">${marks}</span></button>`;
    }).join('');
    const seg = <T extends string>(kind: string, list: [T, string, boolean?][], now: T) => `<div class="seg">${list.map(([v, name, off]) => `<button data-${kind}="${v}" class="${v === now ? 'on' : ''}" aria-pressed="${v === now}" aria-disabled="${!!off}">${name}</button>`).join('')}</div>`;
    const endless = p.endless(level, this.difficulty);
    el(this.overlay, '.options').innerHTML = `${seg('difficulty', DIFFICULTY_IDS.map((d) => [d, DIFFICULTIES[d].name]), this.difficulty)}${seg('mode', [['campaign', '十波'], ['endless', '無盡', !p.endlessUnlocked(level)]], this.mode)}
      <p class="note">${DIFFICULTIES[this.difficulty].desc}${this.mode === 'endless' ? `敵人會一直來，看你能守幾波。${endless ? `最佳紀錄：${endless.waves} 波。` : ''}` : p.endlessUnlocked(level) ? '' : '通過這一關後開啟無盡模式。'}</p>`;
    const { def, ult } = { def: HEROES[this.hero], ult: HEROES[this.hero].ult };
    el(this.overlay, '.party').innerHTML = `<p class="note"><b>英雄</b>　選一位和你並肩作戰</p><div class="heroes">${HERO_IDS.map((id) => `<button class="who${id === this.hero ? ' on' : ''}" data-hero="${id}" aria-pressed="${id === this.hero}" style="--h:${tint(id)}" title="${HEROES[id].name}：${HEROES[id].desc}">${face(id)}<b>${HEROES[id].name.split(' ')[0]}</b></button>`).join('')}</div>
      <div class="hero-about" style="--h:${tint(this.hero)}"><p><b>${def.name}</b><i>${def.role}</i></p><p>${def.desc}</p><p><b class="ult-name">大招　${ult.name}</b>${ult.desc}</p></div>`;
    el(this.overlay, '.kit').innerHTML = `<p class="note"><b>主動技能</b>　選兩個帶進戰場</p><div class="picks">${SKILL_IDS.map((id) => {
      const at = this.skills.indexOf(id);
      return `<button class="pick ${id}${at < 0 ? '' : ' on'}" data-pick="${id}" aria-pressed="${at >= 0}"><span class="skill-ico">${SKILL_ICON[id]}</span><span class="what"><b>${SKILLS[id].name}${at < 0 ? '' : `<kbd>${KEYS[at]}</kbd>`}</b><small>${SKILLS[id].desc}</small></span></button>`;
    }).join('')}</div><ul class="mine">${mine(this.skills)}</ul>`;
    // the buttons are new ones: keep the keyboard where it was
    for (const k of ['level', 'difficulty', 'mode', 'hero', 'pick']) if (focus?.[k]) this.overlay.querySelector<HTMLElement>(`[data-${k}="${focus[k]}"]`)?.focus();
  }

  loading(text: string): void {
    this.loaded = false;
    const b = this.overlay.querySelector<HTMLElement>('.go[data-a="start"]');
    if (!b) return;
    b.textContent = text;
    b.setAttribute('aria-disabled', 'true');
    this.overlay.querySelector('.continue')?.setAttribute('aria-disabled', 'true');
  }
  ready(): void {
    this.loaded = true;
    const b = this.overlay.querySelector<HTMLElement>('.go[data-a="start"]');
    if (!b) return;
    b.textContent = '點燃聖火';
    b.setAttribute('aria-disabled', 'false');
    const more = this.overlay.querySelector<HTMLElement>('.continue');
    more?.setAttribute('aria-disabled', 'false');
    if (document.activeElement === document.body) (more ?? b).focus({ preventScroll: true }); // the page begins at its top
  }
  lostSave(): void {
    this.renderTitle();
    this.ready();
    el(this.overlay, '.resume-box').insertAdjacentHTML('beforeend', '<p class="note">上次的進度無法讀取。</p>'); // another tab may have left a good one meanwhile
  }
  /** A map could not be loaded. The saved game is not lost. */
  mayContinue(why: string): void {
    this.overlay.querySelector('.continue')?.setAttribute('aria-disabled', 'false');
    el(this.overlay, '.resume-box').insertAdjacentHTML('beforeend', `<p class="note">${why}</p>`);
  }

  // ---- pause and end -----------------------------------------------------
  /** forgetful: the browser stores nothing, the game ends with the page */
  showPause(title = '暫停', forgetful = false): void {
    const q = (k: QualityName, n: string) => `<button data-q="${k}" class="${this.info.quality === k ? 'on' : ''}"${forgetful && this.info.quality !== k ? ' data-sure="結束這一局？"' : ''}>${n}</button>`;
    const slider = (c: Channel, n: string) => `<div class="row"><span>${n}</span><input type="range" min="0" max="100" value="${Math.round(this.info.volume[c] * 100)}" data-channel="${c}" aria-label="${n}"></div>`;
    this.overlay.className = 'overlay';
    this.overlay.innerHTML = `<div class="sheet small"><h2>${title}</h2><button class="go" data-a="resume">繼續</button>
      <div class="row"><span>畫質</span><div class="seg">${q('high', '高')}${q('medium', '中')}${q('low', '低')}</div></div><p class="note">${forgetful ? '瀏覽器不讓遊戲儲存進度：切換畫質、重新整理或關閉分頁，這一局就會結束。' : '切換畫質會重新載入，然後接著玩這一局。'}</p>
      <ul class="mine">${this.game?.hero ? heroRow(this.game.hero.id) : ''}${this.game ? mine(this.game.skills) + lootList(this.game.loot) : ''}</ul>
      ${slider('music', '音樂')}${slider('sfx', '音效')}
      <button class="ghost" data-a="restart" data-sure="再按一次，這一局就重新開始">重新開始這一局</button><button class="ghost" data-a="title">回到選關（保留進度）</button><p class="note">顯示卡：<span class="gpu"></span>（${this.info.backend}）</p></div>`;
    for (const input of this.overlay.querySelectorAll('input')) {
      input.addEventListener('input', () => { const c = input.dataset.channel as Channel; this.info.volume[c] = Number(input.value) / 100; this.act.volume(c, this.info.volume[c]); });
    }
    el(this.overlay, '.gpu').textContent = this.info.gpu.name || '不明';
    this.openOverlay();
  }

  /** first: this map had not been beaten before */
  showEnd(g: Game, result: { record: boolean; stored: boolean }, first: boolean): void {
    const won = g.phase === 'won';
    const endless = g.mode === 'endless';
    const news = [
      result.record && !first ? '新紀錄！' : '',
      won && first ? '已開啟這一關的無盡模式' : '',
      result.stored ? '' : '瀏覽器不讓遊戲儲存，關閉分頁後這次的成績就會消失。',
    ].filter(Boolean);
    const best = endless ? this.progress.endless(g.level.id, g.difficulty) : null;
    const next = won && g.level.id < LEVEL_IDS.length;
    this.overlay.className = `overlay end ${won ? 'won' : 'lost'}`;
    this.overlay.innerHTML = `<div class="sheet small"><h2>${won ? (g.level.id === LEVEL_IDS.length ? '黎明到來' : '聖火長明') : '聖火熄滅'}</h2>
      ${won ? stars(starsOf(g)) : `<p class="lead">${endless ? `你守住了 ${g.survived} 波。${best && !result.record ? `最佳紀錄是 ${best.waves} 波。` : ''}` : `亡者在第 ${g.wave} 波吞沒了${g.level.name}。`}</p>`}
      ${news.map((n) => `<p class="news">${n}</p>`).join('')}
      <dl>${endless ? '' : `<dt>剩餘生命</dt><dd>${g.lives} / ${g.maxLives}</dd>`}<dt>擊殺</dt><dd>${g.kills}</dd><dt>時間</dt><dd>${clock(g.time)}</dd></dl>${g.loot.size ? `<div class="boons">${lootRow(g.loot, 8)}</div>` : ''}
      ${next ? `<button class="go" data-a="next-level">前往第 ${g.level.id + 1} 關</button><button class="ghost" data-a="restart">再玩一次這一關</button>` : '<button class="go" data-a="restart">再來一局</button>'}<button class="ghost" data-a="title">選擇關卡</button></div>`;
    this.openOverlay();
  }
}

const mine = (skills: SkillPair): string => skills.map((id) => `<li class="${id}"><span class="skill-ico">${SKILL_ICON[id]}</span><span><b>${SKILLS[id].name}</b>${SKILLS[id].desc}</span></li>`).join('');
const heroRow = (id: HeroId): string => { const d = HEROES[id]; return `<li class="mine-hero">${face(id)}<span><b>${d.name}</b>${d.desc}<br>大招「${d.ult.name}」：${d.ult.desc}</span></li>`; };
function readHero(): HeroId { const saved = store.get('td.hero'); return isHero(saved) ? saved : FIRST_HERO; }
/** the keys for the two skills */
const KEYS = ['G', 'H'];
function readSkills(): SkillPair {
  const saved = store.get('td.skills')?.split(',');
  return isSkillPair(saved) ? saved : FIRST_SKILLS;
}

function about(kind: TowerKind, g: Game): string {
  const { paths, summary } = TOWERS[kind];
  const s = g.baseOf(kind);
  return `<b>${summary}</b>　${s.soldiers ? '集結範圍' : '射程'} ${fmt(s.range)}<br><small>${s.desc}升級三選一：${BRANCHES.map((b) => paths[b][1].name).join('、')}。</small>${comboRow(kind, s)}`;
}
/** Which combos this tower takes part in, and with whom. */
function comboRow(kind: TowerKind, s: TowerStats): string {
  const list = combosOf(kind, s);
  return list.length ? `<p class="combos"><span>${ICON.link}連攜</span>${list.map(({ id, partner }) => `<span class="${id}" title="${COMBOS[id].desc}"><b>${COMBOS[id].name}</b> ＋${partner}</span>`).join('')}</p>` : '';
}
/** What an upgrade adds to them. */
function gained(t: Tower, s: TowerStats): string {
  const had = new Set(combosOf(t.kind, t.stats).map((c) => c.id));
  return combosOf(t.kind, s).filter((c) => !had.has(c.id)).map((c) => `<em class="${c.id}" title="${COMBOS[c.id].desc}">新連攜「${COMBOS[c.id].name}」</em>`).join('');
}

function wallRows(s: WallStats): string {
  const rows: [string, string][] = [['生命', '']];
  if (s.mend) rows.push(['沒被攻擊時修復', `每秒 ${pct(s.mend)}`]);
  if (s.thorns) rows.push(['刺傷攻擊者', fmt(s.thorns)]);
  if (s.slow) rows.push(['減速', `${pct(s.slow)}，${fmt(s.slowTime!)} 秒`]);
  if (s.blast) rows.push(['爆炸傷害', fmt(s.blast)], ['爆炸範圍', fmt(s.radius!)], ['燃燒', `每秒 ${fmt(s.burnDps!)}，${fmt(s.burnTime!)} 秒`]);
  if (s.zoneTime) rows.push(['燃燒地面', `${fmt(s.zoneTime)} 秒`]);
  return rows.map(([k, v], i) => `<dt>${k}</dt><dd${i ? '' : ' class="life"'}>${v}</dd>`).join('');
}
function statRows(s: TowerStats): string {
  const kind = s.type === 'magic' ? '魔法' : '物理';
  const rows: [string, string][] = s.attack === 'beam'
    ? [['每秒傷害', `${fmt(s.damage)} 升到 ${fmt(s.damage * s.rampMax!)} ${kind}`], ['升到最高', `${fmt(s.rampTime!)} 秒`], ['射程', fmt(s.range)]]
    : [['傷害', `${fmt(s.damage)}${s.volley ? ` × ${s.volley}` : ''} ${kind}`], ['間隔', `${fmt(s.cooldown)} 秒`], [s.soldiers ? '集結範圍' : '射程', fmt(s.range)]];
  if (s.soldiers) {
    rows.push(['士兵', `${s.soldiers} 名`], ['每名生命', fmt(s.hp!)], ['補員', `倒下後 ${fmt(s.respawn!)} 秒`]);
    if (s.holds) rows.push(['各擋住', `${s.holds} 個敵人`]);
    if (s.guard) rows.push(['受到的傷害', `−${pct(s.guard)}`]);
    if (s.mend) rows.push(['戰鬥中恢復', `每秒 ${pct(s.mend)}`]);
    if (s.sweep) rows.push(['一次刺中', `${s.sweep} 個敵人`]);
  }
  if (s.beams) rows.push(['光束', `${s.beams} 道`]);
  if (s.chain) rows.push(['連鎖', `${s.chain} 個敵人，每跳 −${Math.round((1 - s.chainFalloff!) * 100)}%`]);
  if (s.splash) rows.push([s.poisonDps ? '毒霧範圍' : '爆炸範圍', fmt(s.splash)]);
  if (s.zoneTime) rows.push([s.poisonDps ? '毒潭' : '燃燒地面', `${fmt(s.zoneTime)} 秒`]);
  if (s.attack === 'line') rows.push(['貫穿', s.returns ? '整條線，去程與回程各一次' : '整條線上的敵人']);
  if (s.frenzy) rows.push(['越丟越快', `最多 ${fmt(1 + s.frenzy)} 倍`]);
  if (s.pierce) rows.push(['無視護甲', pct(s.pierce)]);
  if (s.knockback) rows.push(['擊退', fmt(s.knockback)]);
  if (s.slow) rows.push(['減速', pct(s.slow)]);
  if (s.burnDps) rows.push(['燃燒', `每秒 ${fmt(s.burnDps)}`]);
  if (s.poisonDps) rows.push(['中毒', `每層每秒 ${fmt(s.poisonDps)}，最多 ${s.poisonStacks} 層`]);
  if (s.plague) rows.push(['傳染範圍', fmt(s.plague)]);
  if (s.acid) rows.push(['降低護甲', pct(s.acid)]);
  if (s.stun) rows.push([s.chain ? '麻痺' : '擊暈', `${s.stun} 秒`]);
  if (s.brittle) rows.push(['目標受到的傷害', `+${pct(s.brittle)}，${fmt(s.brittleTime!)} 秒`]);
  if (s.bounty) rows.push(['擊殺金幣', `+${pct(s.bounty)}`]);
  if (s.haste) rows.push(['其他塔攻速', `+${pct(s.haste)}`]);
  if (s.freezeEvery) rows.push(['冰凍', `每 ${s.freezeEvery} 發 ${fmt(s.freezeTime!)} 秒`]);
  return rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}
