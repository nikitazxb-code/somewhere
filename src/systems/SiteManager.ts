import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { GAME_DATA } from '../data/gameData';
import { phaseAt, type DayPhase } from './dayNight';
import type { NpcDef } from '../data/types';
import { Npc } from '../entities/Npc';
import type { Vec2 } from '../input/moveVector';
import type { BlockedFn } from '../world/collision';
import { hashCoords, type Rng } from '../world/rng';
import type { Site, SiteLayout } from '../world/siteLayout';
import type { SitePlan } from '../world/SitePlan';
import type { Chests } from './Chests';
import { t } from './I18n';
import type { Interactable } from './interact';
import type { WorldChanges } from './WorldChanges';

/** Площадки оживают ближе этого радиуса (тайлы) и засыпают дальше второго. */
const ACTIVATE = 40;
const DEACTIVATE = 52;
const CHECK_INTERVAL = 0.5;
/** Радиус прогулки жителя в тайлах. */
const VILLAGER_ROAM = 6;
/** Сколько секунд житель идёт домой, прежде чем исчезнуть за дверью. */
const HOMEWARD_TIME = 14;

export interface SiteHooks {
  talk(npc: Npc, site: Site): void;
  enterDungeon(site: Site): void;
  /** Полное восстановление (святилище, родник) с сообщением. */
  bless(toast: string): void;
  /** Охрана лагеря или руин: стая у точки (mob null — по биому). */
  spawnGuards(mob: string | null, x: number, y: number, tag: string): void;
  enterVillage(site: Site): void;
  /** Арена босса рядом / далеко. */
  arm(site: Site, bossId: string, spot: Vec2): void;
  disarm(site: Site): void;
  monolith(): void;
  /** Потерявшийся житель и квестовый сундук на площадке. */
  extras(site: Site): { lost: boolean; chest: { id: string; table: string } | null };
  /** Час суток (распорядок жителей). */
  hour(): number;
}

interface ActiveSite {
  site: Site;
  layout: SiteLayout;
  npcs: Npc[];
  fires: Phaser.GameObjects.Sprite[];
  /** Потерявшийся житель (поручение «найти»). */
  lost: Npc | null;
  questChest: string | null;
  monolith: Phaser.GameObjects.Image | null;
  /** Часть суток, по которой расставлены жители. */
  phase: DayPhase | null;
  /** Жители, идущие домой (ночь): сколько ещё ждать, прежде чем «зайти». */
  homeward: Map<Npc, number>;
}

/** Название деревни: из списка в i18n по номеру площадки. */
export function villageName(seed: number, site: Site): string {
  const names = t('village.names').split(',');
  return names[hashCoords(seed, site.id, 0, 0x7a1e) % names.length] ?? '';
}

/** Жители, постройки с огнём, сундуки и охрана вокруг героя на поверхности. */
export class SiteManager {
  private active = new Map<number, ActiveSite>();
  private acc = CHECK_INTERVAL;
  private villagers: NpcDef[];
  private lastVillage: number | null = null;
  /** Монолит разбит (после финала). */
  private monolithBroken = false;
  enabled = true;

  constructor(
    private scene: Phaser.Scene,
    private plan: SitePlan,
    private seed: number,
    private changes: WorldChanges,
    private chests: Chests,
    private rng: Rng,
    private hooks: SiteHooks,
  ) {
    this.villagers = [...GAME_DATA.npcs.values()].filter((n) => n.role === 'villager');
  }

  private npcFor(role: string, n: number, site: Site, id?: string): NpcDef | undefined {
    if (id) return GAME_DATA.npcs.get(id);
    if (role !== 'villager') return [...GAME_DATA.npcs.values()].find((d) => d.role === role);
    return this.villagers[(hashCoords(this.seed, site.id, n, 0x11) >>> 0) % this.villagers.length];
  }

  update(dt: number, player: Vec2, blocked: BlockedFn): void {
    if (!this.enabled) return;
    this.acc += dt;
    if (this.acc >= CHECK_INTERVAL) {
      this.acc = 0;
      this.refresh(player);
    }
    for (const a of this.active.values()) {
      for (const n of a.npcs) n.update(dt, this.rng, blocked);
      a.lost?.update(dt, this.rng, blocked);
      for (const [n, left] of a.homeward) {
        const t = left - dt;
        if (t <= 0 || n.distanceHome() < TILE) {
          n.setAway(true);
          a.homeward.delete(n);
        } else a.homeward.set(n, t);
      }
    }
  }

  /** Включение и выключение площадок по расстоянию; приветствие деревни. */
  private refresh(player: Vec2): void {
    const tx = player.x / TILE;
    const ty = player.y / TILE;
    for (const [id, a] of this.active)
      if (Math.hypot(a.site.x - tx, a.site.y - ty) > DEACTIVATE) {
        this.deactivate(a);
        this.active.delete(id);
      }
    for (const site of this.plan.sitesNear(Math.floor(tx), Math.floor(ty), ACTIVATE))
      if (!this.active.has(site.id)) this.activate(site);
    const phase = phaseAt(this.hooks.hour());
    for (const a of this.active.values()) {
      this.syncExtras(a);
      if (a.phase !== phase) this.schedule(a, phase, false);
    }
    const village = this.plan.siteAt(Math.floor(tx), Math.floor(ty), 0, 'village');
    if (village && village.id !== this.lastVillage) {
      this.changes.visitedVillages.add(village.id);
      this.hooks.enterVillage(village);
    }
    this.lastVillage = village ? village.id : null;
  }

  private activate(site: Site): void {
    const layout = this.plan.layout(site);
    const a: ActiveSite = {
      site,
      layout,
      npcs: [],
      fires: [],
      lost: null,
      questChest: null,
      monolith: null,
      phase: null,
      homeward: new Map(),
    };
    for (const n of layout.npcs) {
      const def = this.npcFor(n.role, n.n, site, n.id);
      if (!def) continue;
      const walker = n.role === 'villager' || n.role === 'adman';
      const roam = walker ? VILLAGER_ROAM * TILE : n.role === 'elder' ? 2 * TILE : 0;
      const home = walker ? { x: (site.x + 0.5) * TILE, y: (site.y + 0.5) * TILE } : undefined;
      a.npcs.push(new Npc(this.scene, def, (n.x + 0.5) * TILE, (n.y + 0.9) * TILE, roam, home));
    }
    for (const f of layout.fires) {
      const px = (f.x + 0.5) * TILE;
      const py = (f.y + 0.5) * TILE;
      a.fires.push(
        this.scene.add
          .sprite(px, py, TEX.campfire, 0)
          .setOrigin(0.5, 13 / 16)
          .setDepth(py)
          .play('campfire'),
      );
    }
    for (const c of layout.chests) this.chests.add(c);
    for (const g of layout.guards)
      this.hooks.spawnGuards(g.mob, (g.x + 0.5) * TILE, (g.y + 0.9) * TILE, `site:${site.id}`);
    if (layout.boss) this.hooks.arm(site, layout.boss.id, layout.boss);
    if (layout.monolith) {
      const px = layout.monolith.x * TILE;
      const py = (layout.monolith.y - 1) * TILE + 2;
      a.monolith = this.scene.add
        .image(px, py, TEX.monolith, this.monolithBroken ? 1 : 0)
        .setOrigin(0.5, 1)
        .setDepth(py);
    }
    this.active.set(site.id, a);
    this.syncExtras(a);
    this.schedule(a, phaseAt(this.hooks.hour()), true);
  }

  /**
   * Распорядок селян: днём гуляют по деревне, вечером у трактира, ночью по домам.
   * instant — площадка только появилась: сразу на месте, без прогулки.
   */
  private schedule(a: ActiveSite, phase: DayPhase, instant: boolean): void {
    a.phase = phase;
    a.homeward.clear();
    const homes = a.layout.homes;
    const inn = a.layout.inn;
    const center = { x: (a.site.x + 0.5) * TILE, y: (a.site.y + 0.5) * TILE };
    const front = (p: { x: number; y: number }, dx = 0) => ({
      x: (p.x + 0.5 + dx) * TILE,
      y: (p.y + 1.6) * TILE,
    });
    let i = 0;
    for (const n of a.npcs) {
      if (n.def.role !== 'villager') continue;
      const door = homes.length ? front(homes[i % homes.length] as { x: number; y: number }) : center;
      if (phase === 'night') {
        n.setHome(door, TILE * 0.5);
        if (instant || n.away) {
          n.placeAt(door);
          n.setAway(true);
        } else a.homeward.set(n, HOMEWARD_TIME);
      } else {
        // Утром выходят из своих дверей
        if (n.away) {
          n.placeAt(door);
          n.setAway(false);
        }
        if (phase === 'evening' && inn) {
          const spot = front(inn, (i % 3) - 1);
          n.setHome(spot, TILE * 2);
          if (instant) n.placeAt(spot);
        } else n.setHome(center, VILLAGER_ROAM * TILE);
      }
      i++;
    }
  }

  /** Потерявшийся и квестовый сундук появляются и исчезают вместе с поручением. */
  private syncExtras(a: ActiveSite): void {
    const ex = this.hooks.extras(a.site);
    if (ex.lost && !a.lost) {
      const def = GAME_DATA.npcs.get('lost');
      if (def) a.lost = new Npc(this.scene, def, (a.site.x + 1.5) * TILE, (a.site.y + 1.9) * TILE, TILE);
    } else if (!ex.lost && a.lost) {
      a.lost.destroy();
      a.lost = null;
    }
    const want = ex.chest?.id ?? null;
    if (want !== a.questChest) {
      const old = a.questChest;
      if (old) this.chests.remove((c) => c.id === old);
      if (ex.chest) this.chests.add({ ...ex.chest, x: a.site.x - 2, y: a.site.y + 1 });
      a.questChest = want;
    }
  }

  private deactivate(a: ActiveSite): void {
    for (const n of a.npcs) n.destroy();
    for (const f of a.fires) f.destroy();
    a.lost?.destroy();
    a.monolith?.destroy();
    if (a.layout.boss) this.hooks.disarm(a.site);
    const ids = new Set(a.layout.chests.map((c) => c.id));
    if (a.questChest) ids.add(a.questChest);
    this.chests.remove((c) => ids.has(c.id));
  }

  breakMonolith(): void {
    this.monolithBroken = true;
    for (const a of this.active.values()) a.monolith?.setFrame(1);
  }

  /** Всё убрать (вход в подземелье). */
  clear(): void {
    for (const a of this.active.values()) this.deactivate(a);
    this.active.clear();
    this.lastVillage = null;
    this.acc = CHECK_INTERVAL;
  }

  /** Точки, где мобы не появляются: деревни с запасом. */
  isSafe(px: number, py: number): boolean {
    return this.plan.siteAt(Math.floor(px / TILE), Math.floor(py / TILE), 10, 'village') !== null;
  }

  interactables(): Interactable[] {
    const out: Interactable[] = [];
    for (const a of this.active.values()) {
      a.npcs.forEach((npc, i) => {
        if (npc.away) return;
        out.push({
          key: `npc${a.site.id}-${i}`,
          x: npc.x,
          y: npc.y,
          reach: 30,
          hint: 'hint.talk',
          params: { name: `npc.${npc.def.id}` },
          act: () => this.hooks.talk(npc, a.site),
        });
      });
      const e = a.layout.entrance;
      if (e)
        out.push({
          x: (e.x + 0.5) * TILE,
          y: (e.y + 1) * TILE,
          reach: 20,
          hint: 'hint.entrance',
          act: () => this.hooks.enterDungeon(a.site),
        });
      const lost = a.lost;
      if (lost)
        out.push({
          key: `lost${a.site.id}`,
          x: lost.x,
          y: lost.y,
          reach: 30,
          hint: 'hint.talk',
          params: { name: 'npc.lost' },
          act: () => this.hooks.talk(lost, a.site),
        });
      const mono = a.layout.monolith;
      if (mono)
        out.push({
          x: mono.x * TILE,
          y: (mono.y + 0.5) * TILE,
          reach: 30,
          hint: 'hint.monolith',
          act: () => this.hooks.monolith(),
        });
      const sp = a.layout.spring;
      if (sp)
        out.push({
          x: (sp.x + 0.5) * TILE,
          y: (sp.y + 0.5) * TILE,
          reach: 24,
          hint: 'hint.spring',
          act: () => this.hooks.bless('toast.spring'),
        });
      const s = a.layout.shrine;
      if (s)
        out.push({
          x: (s.x + 0.5) * TILE,
          y: (s.y + 0.5) * TILE,
          reach: 22,
          hint: 'hint.shrine',
          act: () => this.hooks.bless('toast.blessed'),
        });
    }
    return out;
  }

  /** Трактир ближайшей активной деревни (точка возрождения). */
  innOf(site: Site): Vec2 | null {
    const inn = this.plan.layout(site).inn;
    return inn ? { x: (inn.x + 0.5) * TILE, y: (inn.y + 1.4) * TILE } : null;
  }
}
