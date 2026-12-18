import { TILE } from '../art/tiles';
import type { NpcRoleId, ShardId } from '../data/types';
import type { Vec2 } from '../input/moveVector';
import { MONOLITH_SPOT, type Site } from '../world/siteLayout';
import type { SitePlan } from '../world/SitePlan';
import type { HeroState } from './HeroState';
import { t } from './I18n';
import { compass, questForVillage } from './questBoard';
import type { QuestState, SideQuest } from './QuestState';
import { villageName } from './SiteManager';

/** Разговор, собранный кодом (поручения): тексты — ключи i18n. */
export interface CustomTalk {
  speaker: string;
  text: string;
  params?: Record<string, string | number>;
  options: { text: string; id: string }[];
}

/** Что показать, когда герой заговорил с жителем. */
export type TalkRoute = { kind: 'dialog'; start?: string } | { kind: 'custom'; talk: CustomTalk };

/** Цель для стрелки на HUD и мини-карте. */
export interface QuestTarget {
  x: number;
  y: number;
  label: string;
}

const BOSS_SHARD: Record<string, ShardId> = { ent: 'forest', skeleton_king: 'wastes', swamp_queen: 'swamp' };
const SHARD_KIND: Record<ShardId, 'boss_forest' | 'boss_wastes' | 'boss_swamp'> = {
  forest: 'boss_forest',
  wastes: 'boss_wastes',
  swamp: 'boss_swamp',
};

export interface DirectorHooks {
  notify(key: string, params?: Record<string, string | number>): void;
  /** Финал: Монолит разбит. */
  ending(): void;
}

/** Сюжет и поручения: разговоры, награды, цели. Состояние — в QuestState. */
export class QuestDirector {
  constructor(
    private seed: number,
    private plan: SitePlan,
    readonly state: QuestState,
    private hero: HeroState,
    /** Где стоит наставник (у костра старта), пиксели. */
    private mentorAt: Vec2,
    private hooks: DirectorHooks,
  ) {}

  private key(village: Site): string {
    return `v${village.id}`;
  }

  /** Перехват разговора: письмо для старосты, найденный потеряшка. */
  route(role: NpcRoleId, site: Site | null): TalkRoute {
    if (role === 'mentor') return { kind: 'dialog', start: this.state.main };
    if (role === 'lost' && site) {
      const q = this.questAt('find', site);
      if (q)
        return {
          kind: 'custom',
          talk: {
            speaker: 'npc.lost',
            text: 'quest.find.found',
            params: { village: this.villageName(q.village) },
            options: [{ text: 'quest.opt.lead', id: `found:${q.key}` }],
          },
        };
    }
    if (role === 'elder' && site && this.hero.count('letter') > 0) {
      const q = this.questAt('deliver', site);
      if (q)
        return {
          kind: 'custom',
          talk: {
            speaker: 'npc.elder',
            text: 'quest.deliver.done',
            params: { village: this.villageName(q.village) },
            options: [{ text: 'quest.opt.give', id: `deliver:${q.key}` }],
          },
        };
    }
    return { kind: 'dialog' };
  }

  /** Активное поручение с целью на этой площадке. */
  private questAt(type: string, site: Site): SideQuest | null {
    for (const q of this.state.side.values())
      if (q.status === 'active' && q.def.type === type && q.target === site.id) return q;
    return null;
  }

  private villageName(id: number): string {
    const s = this.plan.sites[id];
    return s ? villageName(this.seed, s) : '';
  }

  /** Действие quest в диалоге: у наставника — в путь, у старосты — поручение. */
  action(role: NpcRoleId, site: Site | null): CustomTalk | null {
    if (role === 'mentor') {
      if (this.state.advance('find_village')) this.hooks.notify('quest.updated');
      return null;
    }
    if (role === 'elder' && site) return this.elderTalk(site);
    return null;
  }

  private elderTalk(site: Site): CustomTalk {
    const key = this.key(site);
    const q = this.state.side.get(key);
    const base = { speaker: 'npc.elder' };
    if (!q) {
      const offer = questForVillage(this.seed, site, this.plan);
      return {
        ...base,
        text: `quest.${offer.def.type}.offer`,
        params: this.params(offer.def.item, offer.def.count, site, offer.target),
        options: [
          { text: 'quest.opt.accept', id: `accept:${key}` },
          { text: 'quest.opt.decline', id: 'close' },
        ],
      };
    }
    if (q.status === 'done')
      return { ...base, text: 'quest.thanks', options: [{ text: 'dlg.opt.bye', id: 'close' }] };
    if (this.canTurnIn(q))
      return {
        ...base,
        text: 'quest.turnin',
        options: [{ text: 'quest.opt.reward', id: `reward:${key}` }],
      };
    const target = q.target !== null ? (this.plan.sites[q.target] ?? null) : null;
    return {
      ...base,
      text: `quest.${q.def.type}.remind`,
      params: { ...this.params(q.def.item, q.def.count, site, target), n: q.progress },
      options: [{ text: 'dlg.opt.bye', id: 'close' }],
    };
  }

  private params(
    item: string | undefined,
    count: number,
    from: Site,
    target: Site | null,
  ): Record<string, string | number> {
    const p: Record<string, string | number> = { count };
    if (item) p.item = t(`item.${item}`);
    if (target) {
      p.dir = t(compass(from, target));
      p.dist = Math.round(Math.hypot(target.x - from.x, target.y - from.y));
      if (target.kind === 'village') p.village = villageName(this.seed, target);
    }
    return p;
  }

  private canTurnIn(q: SideQuest): boolean {
    if (q.status === 'ready') return true;
    if (q.status !== 'active') return false;
    if (q.def.type === 'fetch' || q.def.type === 'retrieve')
      return !!q.def.item && this.hero.count(q.def.item) >= q.def.count;
    return false;
  }

  /** Выбор варианта в разговоре, собранном кодом. Возвращает следующий шаг или null (закрыть). */
  choose(id: string, site: Site | null): CustomTalk | null {
    const [verb, key] = id.split(':');
    if (!key) return null;
    const q = this.state.side.get(key);
    if (verb === 'accept' && site && !q) {
      const offer = questForVillage(this.seed, site, this.plan);
      this.state.accept({ key, def: offer.def, village: site.id, target: offer.target?.id ?? null });
      if (offer.def.type === 'deliver' && offer.def.item) this.hero.addItem(offer.def.item);
      this.hooks.notify('quest.accepted', { name: `quest.${offer.def.type}.title` });
      return null;
    }
    if (!q) return null;
    if (verb === 'reward' && this.canTurnIn(q)) {
      if ((q.def.type === 'fetch' || q.def.type === 'retrieve') && q.def.item)
        this.hero.removeItem(q.def.item, q.def.count);
      this.reward(q);
    } else if (verb === 'deliver' && q.def.item && this.hero.removeItem(q.def.item)) {
      this.reward(q);
    } else if (verb === 'found') {
      this.state.markReady(key);
      this.hooks.notify('quest.find.back', { village: this.villageName(q.village) });
    }
    return null;
  }

  private reward(q: SideQuest): void {
    const r = q.def.reward;
    this.hero.addGold(r.gold);
    this.hero.addXp(r.xp);
    if (r.item) this.hero.addItem(r.item);
    this.state.complete(q.key);
    this.hooks.notify('quest.done', { gold: r.gold, xp: r.xp });
  }

  onKill(mobId: string, tag: string | null): void {
    const before = this.state.open().filter((q) => q.status === 'ready').length;
    this.state.onKill(mobId, tag);
    if (this.state.open().filter((q) => q.status === 'ready').length > before)
      this.hooks.notify('quest.readyBack');
  }

  onEnterVillage(): void {
    if (this.state.advance('shards')) this.hooks.notify('quest.updated');
  }

  /** Босс повержен: осколок или путь к разбитию Монолита. */
  onBossKilled(bossId: string): void {
    const shard = BOSS_SHARD[bossId];
    if (shard) {
      this.state.addShard(shard);
      this.hero.addItem(`shard_${shard}`);
      this.hooks.notify('quest.shard', { n: this.state.shards.size });
      if (this.state.main === 'monolith') this.hooks.notify('quest.toMonolith');
    } else if (bossId === 'lord_null' && this.state.advance('shatter')) this.hooks.notify('quest.shatter');
  }

  /** Можно ли драться с боссом. */
  canFight(bossId: string, defeated: boolean): boolean {
    if (bossId === 'lord_null') return this.state.main === 'monolith';
    return !defeated && !this.state.shards.has(BOSS_SHARD[bossId] ?? 'forest');
  }

  /** Подошли к Монолиту и нажали действие. */
  monolith(): void {
    const st = this.state.main;
    if (st === 'shatter') {
      this.hooks.ending();
      return;
    }
    if (st === 'done') this.hooks.notify('quest.monolith.broken');
    else if (st === 'monolith') this.hooks.notify('quest.monolith.guard');
    else this.hooks.notify('quest.monolith.need', { n: this.state.shards.size });
  }

  /** Заметки для площадки: потерявшийся и квестовый сундук. */
  extras(site: Site): { lost: boolean; chest: { id: string; table: string } | null } {
    let lost = false;
    let chest: { id: string; table: string } | null = null;
    for (const q of this.state.side.values()) {
      if (q.target !== site.id || q.status !== 'active') continue;
      if (q.def.type === 'find') lost = true;
      if (q.def.type === 'retrieve' && q.def.item && this.hero.count(q.def.item) === 0)
        chest = { id: `q${q.key}`, table: `quest:${q.def.item}` };
    }
    return { lost, chest };
  }

  /** Отслеживаемая цель для стрелки. */
  target(hero: Vec2): QuestTarget | null {
    const tracked = this.state.side.get(this.state.tracked);
    if (tracked && tracked.status !== 'done') return this.sideTarget(tracked);
    return this.mainTarget(hero);
  }

  private siteTarget(site: Site | null | undefined, label: string): QuestTarget | null {
    return site ? { x: (site.x + 0.5) * TILE, y: (site.y + 0.5) * TILE, label } : null;
  }

  private mainTarget(hero: Vec2): QuestTarget | null {
    const st = this.state.main;
    if (st === 'meet_mentor') return { ...this.mentorAt, label: t('quest.main.meet_mentor') };
    if (st === 'find_village') return this.siteTarget(this.plan.firstVillage, t('quest.main.find_village'));
    if (st === 'shards') {
      // Ближайший к герою из оставшихся осколков
      let best: QuestTarget | null = null;
      for (const tg of this.shardTargets())
        if (!best || Math.hypot(tg.x - hero.x, tg.y - hero.y) < Math.hypot(best.x - hero.x, best.y - hero.y))
          best = tg;
      return best;
    }
    if (st === 'monolith') return this.siteTarget(this.plan.quest.get('monolith'), t('quest.main.monolith'));
    if (st === 'shatter') {
      // Разбить — у самого Монолита, а не в центре арены
      const at = this.siteTarget(this.plan.quest.get('monolith'), t('quest.main.shatter'));
      return at && { ...at, x: at.x + MONOLITH_SPOT.x * TILE, y: at.y + MONOLITH_SPOT.y * TILE };
    }
    return null;
  }

  /** Арены оставшихся осколков. */
  shardTargets(): QuestTarget[] {
    if (this.state.main !== 'shards') return [];
    return (Object.keys(SHARD_KIND) as ShardId[])
      .filter((s) => !this.state.shards.has(s))
      .map((s) =>
        this.siteTarget(
          this.plan.quest.get(SHARD_KIND[s]),
          t('quest.main.shards', { n: this.state.shards.size, place: t(`shard.${s}`) }),
        ),
      )
      .filter((x): x is QuestTarget => x !== null);
  }

  private sideTarget(q: SideQuest): QuestTarget | null {
    const title = t(`quest.${q.def.type}.title`);
    const giver = this.plan.sites[q.village];
    if (q.status === 'ready' || this.canTurnIn(q))
      return this.siteTarget(giver, `${title}: ${t('quest.returnTo')}`);
    if (q.target !== null) return this.siteTarget(this.plan.sites[q.target], title);
    return { x: Number.NaN, y: Number.NaN, label: `${title} (${q.progress}/${q.def.count})` };
  }
}
