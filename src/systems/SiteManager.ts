import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { GAME_DATA } from '../data/gameData';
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

export interface SiteHooks {
  talk(npc: Npc, site: Site): void;
  enterDungeon(site: Site): void;
  bless(): void;
  /** Охрана лагеря или руин: стая у точки (mob null — по биому). */
  spawnGuards(mob: string | null, x: number, y: number): void;
  enterVillage(site: Site): void;
}

interface ActiveSite {
  site: Site;
  layout: SiteLayout;
  npcs: Npc[];
  fires: Phaser.GameObjects.Sprite[];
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

  private npcFor(role: string, n: number, site: Site): NpcDef | undefined {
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
    for (const a of this.active.values()) for (const n of a.npcs) n.update(dt, this.rng, blocked);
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
    const village = this.plan.siteAt(Math.floor(tx), Math.floor(ty), 0, 'village');
    if (village && village.id !== this.lastVillage) {
      this.changes.visitedVillages.add(village.id);
      this.hooks.enterVillage(village);
    }
    this.lastVillage = village ? village.id : null;
  }

  private activate(site: Site): void {
    const layout = this.plan.layout(site);
    const a: ActiveSite = { site, layout, npcs: [], fires: [] };
    for (const n of layout.npcs) {
      const def = this.npcFor(n.role, n.n, site);
      if (!def) continue;
      const roam = n.role === 'villager' ? VILLAGER_ROAM * TILE : n.role === 'elder' ? 2 * TILE : 0;
      const home = n.role === 'villager' ? { x: (site.x + 0.5) * TILE, y: (site.y + 0.5) * TILE } : undefined;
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
    for (const g of layout.guards) this.hooks.spawnGuards(g.mob, (g.x + 0.5) * TILE, (g.y + 0.9) * TILE);
    this.active.set(site.id, a);
  }

  private deactivate(a: ActiveSite): void {
    for (const n of a.npcs) n.destroy();
    for (const f of a.fires) f.destroy();
    const ids = new Set(a.layout.chests.map((c) => c.id));
    this.chests.remove((c) => ids.has(c.id));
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
      a.npcs.forEach((npc, i) =>
        out.push({
          key: `npc${a.site.id}-${i}`,
          x: npc.x,
          y: npc.y,
          reach: 30,
          hint: 'hint.talk',
          params: { name: `npc.${npc.def.id}` },
          act: () => this.hooks.talk(npc, a.site),
        }),
      );
      const e = a.layout.entrance;
      if (e)
        out.push({
          x: (e.x + 0.5) * TILE,
          y: (e.y + 1) * TILE,
          reach: 20,
          hint: 'hint.entrance',
          act: () => this.hooks.enterDungeon(a.site),
        });
      const s = a.layout.shrine;
      if (s)
        out.push({
          x: (s.x + 0.5) * TILE,
          y: (s.y + 0.5) * TILE,
          reach: 22,
          hint: 'hint.shrine',
          act: () => this.hooks.bless(),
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
