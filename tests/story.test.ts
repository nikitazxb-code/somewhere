import { describe, expect, it } from 'vitest';
import bossesJson from '../data/bosses.json';
import { parseBosses } from '../src/data/validate';
import { GAME_DATA } from '../src/data/gameData';
import { attackZones, inZone, phaseIndex, ringDirections } from '../src/systems/bossLogic';
import { compass, questForVillage } from '../src/systems/questBoard';
import { QuestState } from '../src/systems/QuestState';
import { ChunkStore } from '../src/world/ChunkStore';
import { ARENA_BOSS, QUEST_KINDS } from '../src/world/siteLayout';
import { QUEST_RING } from '../src/world/SitePlan';
import { WorldGen } from '../src/world/WorldGen';
import type { BossAttack, QuestDef } from '../src/data/types';

const SEEDS = [1, 42, 777, 12345];

describe('сюжетные площадки', () => {
  it.each(SEEDS)('seed %i: три арены осколков и Монолит на нужном расстоянии', (seed) => {
    const g = new WorldGen(seed);
    for (const kind of QUEST_KINDS) {
      const s = g.sites.quest.get(kind);
      expect(s, kind).toBeDefined();
      if (!s) continue;
      const d = Math.hypot(s.x - g.spawn.x, s.y - g.spawn.y);
      const max = kind === 'monolith' ? 1000 : QUEST_RING.max;
      expect(d, kind).toBeGreaterThanOrEqual(QUEST_RING.min);
      expect(d, kind).toBeLessThanOrEqual(max + 25);
      // На арене есть босс своего вида
      expect(g.sites.layout(s).boss?.id).toBe(ARENA_BOSS[kind]);
    }
    expect(g.sites.layout(g.sites.quest.get('monolith') ?? g.sites.sites[0]!).monolith).not.toBeNull();
  });

  // Пешая достижимость: тропа от первой деревни до арены целиком проходима, затем
  // от конца тропы до точки босса можно дойти (BFS в окрестности арены).
  it.each([42, 777])('seed %i: к каждой арене ведёт проходимая тропа', (seed) => {
    const g = new WorldGen(seed);
    const store = new ChunkStore(g, 400);
    const v = g.sites.firstVillage;
    if (!v) throw new Error('нет деревни');
    let routes = 0;
    g.sites.edges.forEach((e, i) => {
      if (!e.quest) return;
      routes++;
      const target = g.sites.sites[e.b];
      if (!target) throw new Error('нет цели тропы');
      expect([e.a, e.b]).toContain(v.id);
      const tiles = g.sites.roadTiles(i);
      expect(tiles.length).toBeGreaterThan(100);
      const set = new Set(tiles.map((t) => `${t.x},${t.y}`));
      for (const t of tiles) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && set.has(`${t.x + dx},${t.y + dy}`)) n++;
        expect(n).toBeGreaterThan(0);
        // Внутри площадок свои постройки, их проверяет BFS ниже
        if (g.sites.siteAt(t.x, t.y, 0) !== null) continue;
        expect(store.isBlocked(t.x, t.y), `${seed} ${t.x},${t.y}`).toBe(false);
      }
      const layout = g.sites.layout(target);
      const goal = layout.boss ?? target;
      const end = tiles.reduce((a, t) =>
        Math.hypot(t.x - target.x, t.y - target.y) < Math.hypot(a.x - target.x, a.y - target.y) ? t : a,
      );
      expect(Math.hypot(end.x - target.x, end.y - target.y)).toBeLessThan(target.r + 6);
      const R = target.r + 16;
      const seen = new Set<string>([`${end.x},${end.y}`]);
      const queue = [end];
      let found = false;
      while (queue.length && !found) {
        const p = queue.pop();
        if (!p) break;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const x = p.x + dx;
          const y = p.y + dy;
          const k = `${x},${y}`;
          if (seen.has(k) || Math.hypot(x - target.x, y - target.y) > R || store.isBlocked(x, y)) continue;
          seen.add(k);
          if (x === goal.x && y === goal.y) found = true;
          queue.push({ x, y });
        }
      }
      expect(found, `${seed}: босс ${layout.boss?.id ?? 'монолит'} недостижим`).toBe(true);
    });
    expect(routes).toBe(QUEST_KINDS.length);
  });
});

describe('логика боссов', () => {
  const ent = GAME_DATA.bosses.get('ent');
  if (!ent) throw new Error('нет энта');

  it('фаза по доле здоровья', () => {
    expect(phaseIndex(ent, 1)).toBe(0);
    expect(phaseIndex(ent, 0.7)).toBe(0);
    expect(phaseIndex(ent, 0.5)).toBe(1);
    expect(phaseIndex(ent, 0.1)).toBe(2);
  });

  it('у каждого босса 2–3 фазы, Лорд Нулл без осколка', () => {
    for (const b of GAME_DATA.bosses.values()) {
      expect(b.phases.length).toBeGreaterThanOrEqual(2);
      expect(b.phases.length).toBeLessThanOrEqual(3);
    }
    expect(GAME_DATA.bosses.get('lord_null')?.shard).toBeNull();
    const shards = [...GAME_DATA.bosses.values()].map((b) => b.shard).filter(Boolean);
    expect(shards.sort()).toEqual(['forest', 'swamp', 'wastes']);
  });

  it('валидация отвергает босса с одной фазой', () => {
    const raw = structuredClone(bossesJson) as { bosses: { phases: unknown[] }[] };
    const first = raw.bosses[0];
    if (first) first.phases = first.phases.slice(0, 1);
    expect(() => parseBosses(raw)).toThrow();
  });

  const attack = (kind: BossAttack['kind'], extra: Partial<BossAttack> = {}): BossAttack => ({
    kind,
    windup: 1,
    cooldown: 1,
    damage: 10,
    radius: 20,
    count: 1,
    length: 100,
    ...extra,
  });

  it('удар по земле — круг вокруг босса', () => {
    const [z] = attackZones(attack('slam'), { x: 0, y: 0 }, { x: 50, y: 0 }, () => 0.5);
    expect(z && inZone(z, { x: 15, y: 0 })).toBe(true);
    expect(z && inZone(z, { x: 30, y: 0 })).toBe(false);
  });

  it('прицельные круги: первый под героем, остальные рядом', () => {
    const zones = attackZones(attack('target', { count: 3 }), { x: 0, y: 0 }, { x: 100, y: 0 }, () => 0.3);
    expect(zones).toHaveLength(3);
    expect(zones[0] && inZone(zones[0], { x: 100, y: 0 })).toBe(true);
  });

  it('рывок — полоса к герою', () => {
    const [z] = attackZones(
      attack('charge', { radius: 10, length: 120 }),
      { x: 0, y: 0 },
      { x: 0, y: 80 },
      () => 0,
    );
    if (!z) throw new Error('нет зоны');
    expect(inZone(z, { x: 0, y: 110 })).toBe(true);
    expect(inZone(z, { x: 30, y: 60 })).toBe(false);
    expect(inZone(z, { x: 0, y: -30 })).toBe(false);
  });

  it('веер снарядов: первый летит в героя, все единичные', () => {
    const dirs = ringDirections(8, { x: 0, y: 0 }, { x: 0, y: 10 });
    expect(dirs).toHaveLength(8);
    expect(dirs[0]?.x).toBeCloseTo(0);
    expect(dirs[0]?.y).toBeCloseTo(1);
    for (const d of dirs) expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
  });
});

describe('состояние сюжета и поручений', () => {
  const def = (type: QuestDef['type'], count: number, mobs?: string[]): QuestDef => ({
    id: `q_${type}`,
    type,
    count,
    mobs,
    reward: { gold: 1, xp: 1 },
  });

  it('этапы идут только вперёд, три осколка ведут к Монолиту', () => {
    const q = new QuestState();
    expect(q.advance('find_village')).toBe(true);
    expect(q.advance('meet_mentor')).toBe(false);
    q.advance('shards');
    q.addShard('forest');
    q.addShard('forest');
    q.addShard('swamp');
    expect(q.main).toBe('shards');
    q.addShard('wastes');
    expect(q.main).toBe('monolith');
  });

  it('охота и зачистка считают убийства, затем готово к сдаче', () => {
    const q = new QuestState();
    q.accept({ key: 'a', def: def('kill', 2, ['wolf']), village: 0, target: null });
    q.accept({ key: 'b', def: def('clear', 2), village: 0, target: 9 });
    expect(q.tracked).toBe('b');
    q.onKill('goblin', null);
    q.onKill('wolf', null);
    q.onKill('bandit', 'site:9');
    q.onKill('bandit', 'site:3');
    expect(q.side.get('a')?.progress).toBe(1);
    expect(q.side.get('b')?.progress).toBe(1);
    q.onKill('wolf', 'site:9');
    expect(q.side.get('a')?.status).toBe('ready');
    expect(q.side.get('b')?.status).toBe('ready');
    q.complete('b');
    expect(q.tracked).toBe('main');
    expect(q.open().map((s) => s.key)).toEqual(['a']);
  });

  it('поручение деревни детерминировано и имеет цель, если она нужна', () => {
    for (const seed of SEEDS) {
      const g = new WorldGen(seed);
      const villages = g.sites.sites.filter((s) => s.kind === 'village').slice(0, 6);
      for (const v of villages) {
        const a = questForVillage(seed, v, g.sites);
        const b = questForVillage(seed, v, g.sites);
        expect(b.def.id).toBe(a.def.id);
        expect(b.target?.id).toBe(a.target?.id);
        const needsTarget = ['find', 'clear', 'retrieve', 'deliver'].includes(a.def.type);
        if (needsTarget) expect(a.target).not.toBeNull();
      }
    }
  });

  it('в данных есть все шесть типов поручений', () => {
    const types = new Set([...GAME_DATA.quests.values()].map((q) => q.type));
    expect([...types].sort()).toEqual(['clear', 'deliver', 'fetch', 'find', 'kill', 'retrieve']);
  });

  it('сторона света', () => {
    expect(compass({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe('dir.e');
    expect(compass({ x: 0, y: 0 }, { x: 0, y: -10 })).toBe('dir.n');
    expect(compass({ x: 0, y: 0 }, { x: -10, y: 10 })).toBe('dir.sw');
  });
});
