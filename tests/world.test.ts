import { describe, expect, it } from 'vitest';
import { isBlockingTile, TileId } from '../src/art/tiles';
import { Biome, classifyBiome } from '../src/world/biomes';
import { CHUNK, NO_OBJECT, WORLD_TILES } from '../src/world/chunk';
import { ChunkStore } from '../src/world/ChunkStore';
import { Explored } from '../src/world/Explored';
import { SimplexNoise } from '../src/world/noise';
import { SPAWN_CLEAR_RADIUS, WorldGen } from '../src/world/WorldGen';

const SEEDS = [1, 42, 777, 123456, 2024];

describe('шум', () => {
  it('детерминирован и в пределах [-1, 1]', () => {
    const a = new SimplexNoise(5);
    const b = new SimplexNoise(5);
    for (let i = 0; i < 2000; i++) {
      const x = i * 0.37 - 300;
      const y = i * 0.91 + 17;
      const v = a.fbm(x, y, 4);
      expect(v).toBe(b.fbm(x, y, 4));
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
    expect(new SimplexNoise(6).noise(1.5, 2.5)).not.toBe(a.noise(1.5, 2.5));
  });
});

describe('генерация мира', () => {
  it('один seed даёт одинаковые чанки (два прогона)', () => {
    const g1 = new WorldGen(42);
    const g2 = new WorldGen(42);
    for (const [cx, cy] of [
      [64, 64],
      [10, 90],
      [0, 0],
      [127, 127],
      [-1, 5],
    ] as const) {
      expect(g1.generateChunk(cx, cy)).toEqual(g2.generateChunk(cx, cy));
    }
  });

  it('чанк не зависит от порядка загрузки', () => {
    const a = new WorldGen(777);
    const first = a.generateChunk(70, 61);
    a.generateChunk(3, 3);
    a.generateChunk(100, 20);
    const b = new WorldGen(777);
    b.generateChunk(100, 20);
    expect(b.generateChunk(70, 61)).toEqual(first);
    expect(a.generateChunk(70, 61)).toEqual(first);
  });

  it('разные seed дают разные миры', () => {
    expect(new WorldGen(1).generateChunk(64, 64)).not.toEqual(new WorldGen(2).generateChunk(64, 64));
  });

  it('старт на суше, поляна вокруг свободна', () => {
    for (const seed of SEEDS) {
      const store = new ChunkStore(new WorldGen(seed));
      const { x, y } = store.gen.spawn;
      for (let dy = -SPAWN_CLEAR_RADIUS; dy <= SPAWN_CLEAR_RADIUS; dy++)
        for (let dx = -SPAWN_CLEAR_RADIUS; dx <= SPAWN_CLEAR_RADIUS; dx++)
          if (Math.hypot(dx, dy) <= SPAWN_CLEAR_RADIUS - 1)
            expect(store.isBlocked(x + dx, y + dy), `seed ${seed} (${dx},${dy})`).toBe(false);
    }
  });

  it('за краем мира и у края океан', () => {
    const store = new ChunkStore(new WorldGen(3));
    expect(store.isBlocked(-5, 100)).toBe(true);
    expect(store.isBlocked(WORLD_TILES + 3, 100)).toBe(true);
    expect(store.groundAt(4, WORLD_TILES / 2)).toBe(TileId.deepWater);
  });

  it('в кольце 300–900 тайлов от старта есть лес, болото, пустошь и горы', () => {
    const needed = [Biome.forest, Biome.swamp, Biome.wasteland, Biome.mountains];
    for (const seed of SEEDS) {
      const g = new WorldGen(seed);
      const found = new Set<number>();
      for (let r = 300; r <= 900; r += 25)
        for (let a = 0; a < 360; a += 4) {
          const ang = (a * Math.PI) / 180;
          found.add(
            g.terrain(Math.round(g.spawn.x + Math.cos(ang) * r), Math.round(g.spawn.y + Math.sin(ang) * r))
              .biome,
          );
        }
      for (const b of needed) expect(found.has(b), `seed ${seed}, биом ${b}`).toBe(true);
    }
  });

  it('на воду ставятся только кувшинки', () => {
    const g = new WorldGen(42);
    for (let cy = 60; cy < 68; cy++)
      for (let cx = 60; cx < 68; cx++) {
        const c = g.generateChunk(cx, cy);
        for (let i = 0; i < CHUNK * CHUNK; i++) {
          const gr = c.ground[i] as number;
          if (gr === TileId.water || gr === TileId.deepWater || gr === TileId.bogWater)
            expect([NO_OBJECT, TileId.lily + 1]).toContain(c.objects[i]);
        }
      }
  });

  it('классификация биомов по краям диапазона', () => {
    expect(classifyBiome(0.1, 0.5, 0.5)).toBe(Biome.deepWater);
    expect(classifyBiome(0.95, 0.5, 0.2)).toBe(Biome.snow);
    expect(classifyBiome(0.5, 0.2, 0.9)).toBe(Biome.wasteland);
    expect(classifyBiome(0.45, 0.7, 0.5)).toBe(Biome.swamp);
    expect(classifyBiome(0.5, 0.3, 0.4)).toBe(Biome.plains);
  });

  it('брод проходим, вода нет', () => {
    expect(isBlockingTile(TileId.ford)).toBe(false);
    expect(isBlockingTile(TileId.water)).toBe(true);
  });
});

describe('кэш чанков', () => {
  it('размер ограничен, вытесняются самые старые', () => {
    const store = new ChunkStore(new WorldGen(9), 8);
    for (let i = 0; i < 30; i++) store.get(i, 0);
    expect(store.size).toBe(8);
    expect(store.has(29, 0)).toBe(true);
    expect(store.has(0, 0)).toBe(false);
  });

  it('обращение освежает чанк', () => {
    const store = new ChunkStore(new WorldGen(9), 3);
    store.get(0, 0);
    store.get(1, 0);
    store.get(2, 0);
    store.get(0, 0);
    store.get(3, 0);
    expect(store.has(0, 0)).toBe(true);
    expect(store.has(1, 0)).toBe(false);
  });

  it('повторная генерация после вытеснения даёт тот же чанк', () => {
    const store = new ChunkStore(new WorldGen(11), 2);
    const before = store.get(50, 50);
    store.get(1, 1);
    store.get(2, 2);
    expect(store.has(50, 50)).toBe(false);
    expect(store.get(50, 50)).toEqual(before);
  });
});

describe('туман войны', () => {
  it('открывает круг и хранит 128 байт на чанк', () => {
    const e = new Explored();
    expect(e.isExplored(100, 100)).toBe(false);
    e.reveal(100, 100, 5);
    expect(e.isExplored(100, 100)).toBe(true);
    expect(e.isExplored(104, 100)).toBe(true);
    expect(e.isExplored(106, 100)).toBe(false);
    for (const [, m] of e.entries()) expect(m.length).toBe(128);
  });

  it('не выходит за границы мира', () => {
    const e = new Explored();
    e.reveal(0, 0, 3);
    expect(e.isExplored(-1, 0)).toBe(false);
    expect(e.chunkCount).toBe(1);
  });
});
