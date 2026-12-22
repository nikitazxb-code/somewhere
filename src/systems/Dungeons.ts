import { TILE } from '../art/tiles';
import { GAME_DATA } from '../data/gameData';
import type { Mob } from '../entities/Mob';
import type { Vec2 } from '../input/moveVector';
import { generateDungeon, type DungeonTheme } from '../world/dungeon';
import { DungeonStore } from '../world/DungeonStore';
import type { Site } from '../world/siteLayout';
import type { Chests } from './Chests';
import type { Interactable } from './interact';
import type { MobManager } from './MobManager';
import type { WorldChanges } from './WorldChanges';

/** Метка мини-босса на мобе. */
const BOSS_TAG = 'boss:';

export interface DungeonVisit {
  site: Site;
  store: DungeonStore;
  /** Куда вернуться на поверхности (пиксели). */
  back: Vec2;
}

/** Подземелья: генерация по входу, населённость, выход по лестнице. */
export class Dungeons {
  current: DungeonVisit | null = null;

  constructor(
    private seed: number,
    private changes: WorldChanges,
  ) {}

  /** Построить подземелье площадки; герой появится в стартовой комнате. */
  enter(site: Site, back: Vec2, theme?: DungeonTheme): DungeonVisit {
    const plan = generateDungeon(this.seed, site.id, theme);
    this.current = { site, store: new DungeonStore(plan), back };
    return this.current;
  }

  /** Заселить мобами и сундуками (после переключения мира). */
  populate(mobs: MobManager, chests: Chests): void {
    const v = this.current;
    if (!v) return;
    const plan = v.store.plan;
    const bossDown = this.changes.defeatedBosses.has(plan.bossKey);
    for (const m of plan.mobs) {
      if (m.boss && bossDown) continue;
      const def = GAME_DATA.mobs.get(m.mob);
      if (!def) continue;
      const mob = mobs.spawnAt(def, (m.x + 0.5) * TILE, (m.y + 0.9) * TILE);
      if (mob && m.boss) mob.tag = BOSS_TAG + plan.bossKey;
    }
    for (const c of plan.chests) chests.add(c);
  }

  /** Моб повержен: true, если это хранитель подземелья. */
  onKilled(m: Mob): boolean {
    if (!m.tag?.startsWith(BOSS_TAG)) return false;
    this.changes.defeatedBosses.add(m.tag.slice(BOSS_TAG.length));
    return true;
  }

  get startPoint(): Vec2 {
    const p = this.current?.store.plan.start ?? { x: 0, y: 0 };
    return { x: (p.x + 0.5) * TILE, y: (p.y + 0.9) * TILE };
  }

  interactables(leave: () => void): Interactable[] {
    const v = this.current;
    if (!v) return [];
    const e = v.store.plan.exit;
    return [{ x: (e.x + 0.5) * TILE, y: (e.y + 1) * TILE, reach: 22, hint: 'hint.stairs', act: leave }];
  }

  leave(): Vec2 | null {
    const back = this.current?.back ?? null;
    this.current = null;
    return back;
  }
}
