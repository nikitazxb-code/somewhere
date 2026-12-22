import { describe, expect, it } from 'vitest';
import { isBlockingTile, TileId } from '../src/art/tiles';
import { DUNGEON_THEMES, generateDungeon } from '../src/world/dungeon';
import { DungeonStore } from '../src/world/DungeonStore';
import { findRoad, rasterizeRoad } from '../src/world/roads';
import { WorldGen } from '../src/world/WorldGen';

const SEEDS = [1, 42, 777, 12345];

describe('площадки и дороги', () => {
  it('один seed — одни и те же площадки и дороги', () => {
    const a = new WorldGen(42).sites;
    const b = new WorldGen(42).sites;
    expect(b.sites).toEqual(a.sites);
    expect(b.edges).toEqual(a.edges);
    expect(b.roadTiles(0)).toEqual(a.roadTiles(0));
  });

  it('чанк с деревней не зависит от порядка генерации', () => {
    const g1 = new WorldGen(7);
    const v = g1.sites.firstVillage;
    expect(v).not.toBeNull();
    if (!v) return;
    const cx = Math.floor(v.x / 32);
    const cy = Math.floor(v.y / 32);
    const direct = g1.generateChunk(cx, cy);
    const g2 = new WorldGen(7);
    // Сначала соседи, потом нужный чанк
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, -1],
    ] as const)
      g2.generateChunk(cx + dx, cy + dy);
    g2.sites.roadTiles(0);
    const later = g2.generateChunk(cx, cy);
    expect(Array.from(later.ground)).toEqual(Array.from(direct.ground));
    expect(Array.from(later.objects)).toEqual(Array.from(direct.objects));
  });

  it.each(SEEDS)('seed %i: первая деревня рядом со стартом, есть подземелья', (seed) => {
    const g = new WorldGen(seed);
    const v = g.sites.firstVillage;
    expect(v).not.toBeNull();
    if (!v) return;
    expect(Math.hypot(v.x - g.spawn.x, v.y - g.spawn.y)).toBeLessThan(70);
    const kinds = new Set(g.sites.sites.map((s) => s.kind));
    for (const k of ['village', 'dungeon', 'camp', 'ruins', 'tower', 'shrine'])
      expect(kinds.has(k as never)).toBe(true);
    // Подземелье в пешей доступности от старта
    const nearest = Math.min(
      ...g.sites.sites
        .filter((s) => s.kind === 'dungeon')
        .map((s) => Math.hypot(s.x - g.spawn.x, s.y - g.spawn.y)),
    );
    expect(nearest).toBeLessThan(200);
  });

  it('у деревни есть торговец, трактирщик, староста и рекламщик', () => {
    const g = new WorldGen(42);
    const v = g.sites.firstVillage;
    if (!v) throw new Error('нет деревни');
    const roles = new Set(g.sites.layout(v).npcs.map((n) => n.role));
    expect([...roles].sort()).toEqual(['adman', 'elder', 'innkeeper', 'trader', 'villager']);
    expect(g.sites.layout(v).inn).not.toBeNull();
  });

  it('дорога A* обходит препятствие и растеризуется без разрывов', () => {
    const wall = (x: number, y: number) => (x >= 38 && x <= 42 && y < 70 ? Infinity : 1);
    const path = findRoad({ x: 4, y: 40 }, { x: 76, y: 40 }, { x0: 0, y0: 0, x1: 80, y1: 80 }, wall);
    expect(path).not.toBeNull();
    const tiles = rasterizeRoad(path ?? []);
    expect(tiles.some((t) => t.x >= 38 && t.x <= 42 && t.y < 70)).toBe(false);
    const set = new Set(tiles.map((t) => `${t.x},${t.y}`));
    // Каждая клетка дороги касается соседней клетки дороги
    for (const t of tiles) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && set.has(`${t.x + dx},${t.y + dy}`)) n++;
      expect(n).toBeGreaterThan(0);
    }
  });

  it('дороги между деревнями ведут от одной к другой', () => {
    const g = new WorldGen(42);
    expect(g.sites.edges.length).toBeGreaterThan(0);
    const e = g.sites.edges[0];
    if (!e) return;
    const tiles = g.sites.roadTiles(0);
    expect(tiles.length).toBeGreaterThan(10);
    const a = g.sites.sites[e.a];
    const b = g.sites.sites[e.b];
    if (!a || !b) throw new Error('нет концов дороги');
    const near = (s: { x: number; y: number; r: number }) =>
      Math.min(...tiles.map((t) => Math.hypot(t.x - s.x, t.y - s.y))) < s.r + 6;
    expect(near(a)).toBe(true);
    expect(near(b)).toBe(true);
  });
});

describe('подземелья', () => {
  it('детерминированы', () => {
    const a = generateDungeon(5, 17);
    const b = generateDungeon(5, 17);
    expect(Array.from(b.ground)).toEqual(Array.from(a.ground));
    expect(b.mobs).toEqual(a.mobs);
  });

  const CASES = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((id) => DUNGEON_THEMES.map((th) => [id, th] as const));
  it.each(CASES)('подземелье %i (%s): все комнаты, сундуки и босс достижимы от входа', (id, theme) => {
    const plan = generateDungeon(99, id, theme);
    expect(plan.theme).toBe(theme);
    const store = new DungeonStore(plan);
    const S = plan.size;
    const seen = new Uint8Array(S * S);
    const queue = [plan.start];
    seen[plan.start.y * S + plan.start.x] = 1;
    // Лестница — проходимый объект
    expect(store.objectAt(plan.exit.x, plan.exit.y)).toBe(TileId.stairsUp);
    while (queue.length) {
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
        if (x < 0 || y < 0 || x >= S || y >= S || seen[y * S + x] || store.isBlocked(x, y)) continue;
        seen[y * S + x] = 1;
        queue.push({ x, y });
      }
    }
    expect(store.isBlocked(plan.start.x, plan.start.y)).toBe(false);
    for (const r of plan.rooms) expect(seen[(r.y + (r.h >> 1)) * S + r.x + (r.w >> 1)]).toBe(1);
    for (const c of plan.chests) expect(seen[c.y * S + c.x]).toBe(1);
    for (const m of plan.mobs) expect(seen[m.y * S + m.x]).toBe(1);
    expect(plan.mobs.filter((m) => m.boss)).toHaveLength(1);
    // Снаружи — пустота, она непроходима
    expect(isBlockingTile(TileId.void)).toBe(true);
    expect(store.isBlocked(-1, -1)).toBe(true);
  });
});
