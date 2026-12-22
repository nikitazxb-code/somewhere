import { TileId } from '../art/tiles';
import { Biome, classifyBiome, H, type BiomeId } from './biomes';
import { CHUNK, CHUNK_AREA, NO_OBJECT, WORLD_TILES, type ChunkData } from './chunk';
import { SimplexNoise } from './noise';
import { mix32, randomAt } from './rng';
import { SitePlan } from './SitePlan';

/** Радиус безопасной поляны вокруг старта (без объектов). */
export const SPAWN_CLEAR_RADIUS = 7;

export interface TerrainSample {
  h: number;
  moist: number;
  temp: number;
  biome: BiomeId;
  /** Тайл реки или брода, если он есть. */
  river: number | null;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Генератор мира. Всё зависит только от seed и координат:
 * чанк не зависит от порядка загрузки.
 */
export class WorldGen {
  readonly spawn: { x: number; y: number };
  /** Деревни, лагеря, подземелья и дороги. */
  readonly sites: SitePlan;
  private height: SimplexNoise;
  private moisture: SimplexNoise;
  private temperature: SimplexNoise;
  private rivers: SimplexNoise;
  private detail: SimplexNoise;

  constructor(readonly seed: number) {
    this.height = new SimplexNoise(mix32(seed ^ 0x1001));
    this.moisture = new SimplexNoise(mix32(seed ^ 0x2002));
    this.temperature = new SimplexNoise(mix32(seed ^ 0x3003));
    this.rivers = new SimplexNoise(mix32(seed ^ 0x4004));
    this.detail = new SimplexNoise(mix32(seed ^ 0x5005));
    this.spawn = this.findSpawn();
    this.sites = new SitePlan(seed, (x, y) => this.terrain(x, y), this.spawn, SPAWN_CLEAR_RADIUS);
  }

  /** Характеристики местности в тайле (без объектов). */
  terrain(x: number, y: number): TerrainSample {
    const c = WORLD_TILES / 2;
    const dx = (x - c) / c;
    const dy = (y - c) / c;
    const edge = Math.max(Math.abs(dx), Math.abs(dy));
    const centerDist = Math.hypot(dx, dy);

    let h = this.height.fbm(x / 260, y / 260, 5) * 0.5 + 0.5;
    // Материк: суша у центра, океан у краёв мира
    h += 0.12 * (1 - centerDist) - Math.max(0, edge - 0.86) * 3;
    h = clamp01(h);

    const moist = clamp01(this.moisture.fbm(x / 340, y / 340, 3) * 0.6 + 0.5);
    const temp = clamp01(this.temperature.fbm(x / 700, y / 700, 2) * 0.7 + 0.5 - (h > H.mountains ? 0.1 : 0));
    let biome = classifyBiome(h, moist, temp);

    // Реки: узкие «гребни» шума на суше ниже гор
    let river: number | null = null;
    if (h >= H.beach && h < H.mountains + 0.02) {
      const r = Math.abs(this.rivers.fbm(x / 420, y / 420, 3));
      const width = 0.012 + (H.mountains - h) * 0.02;
      if (r < width) {
        // Броды: по ним реку можно перейти пешком
        const ford = this.detail.noise(x / 18, y / 18) > 0.55;
        river = ford ? TileId.ford : TileId.water;
        biome = Biome.river;
      }
    }
    return { h, moist, temp, biome, river };
  }

  generateChunk(cx: number, cy: number): ChunkData {
    const ground = new Uint8Array(CHUNK_AREA);
    const objects = new Uint8Array(CHUNK_AREA);
    const biome = new Uint8Array(CHUNK_AREA);
    const seed = this.seed;
    const sx = this.spawn.x;
    const sy = this.spawn.y;

    for (let ly = 0; ly < CHUNK; ly++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = cx * CHUNK + lx;
        const y = cy * CHUNK + ly;
        const i = ly * CHUNK + lx;
        if (x < 0 || y < 0 || x >= WORLD_TILES || y >= WORLD_TILES) {
          ground[i] = TileId.deepWater;
          biome[i] = Biome.deepWater;
          continue;
        }
        const t = this.terrain(x, y);
        biome[i] = t.biome;
        const r1 = randomAt(seed, x, y, 1);
        const r2 = randomAt(seed, x, y, 2);
        let g: number;
        let o: number = NO_OBJECT;
        if (t.river !== null) g = t.river;
        else {
          g = groundFor(t, r1, this.detail.noise(x / 9, y / 9));
          o = objectFor(t, r2, g);
        }
        // Безопасная поляна у старта
        const sd = Math.hypot(x - sx, y - sy);
        if (sd <= SPAWN_CLEAR_RADIUS) {
          o = NO_OBJECT;
          if (t.river === null && g !== TileId.water && g !== TileId.deepWater)
            g = r1 < 0.15 ? TileId.grassFlowers : TileId.grass;
        }
        ground[i] = g;
        objects[i] = o;
      }
    }
    const chunk = { cx, cy, ground, objects, biome };
    this.sites.apply(chunk);
    return chunk;
  }

  /** Старт: ближайшая к центру равнина без воды рядом. Ищем по спирали. */
  private findSpawn(): { x: number; y: number } {
    const c = WORLD_TILES / 2;
    const ok = (x: number, y: number) => {
      const t = this.terrain(x, y);
      if (t.biome !== Biome.plains) return false;
      // Весь круг поляны (с запасом) без воды, рек и болота
      const R = SPAWN_CLEAR_RADIUS + 3;
      for (let dy = -R; dy <= R; dy += 2)
        for (let dx = -R; dx <= R; dx += 2) {
          if (dx * dx + dy * dy > R * R) continue;
          const s = this.terrain(x + dx, y + dy);
          if (s.river !== null || s.h < H.beach || s.biome === Biome.swamp) return false;
        }
      return true;
    };
    for (let r = 0; r < 1200; r += 6) {
      const steps = Math.max(1, Math.floor((2 * Math.PI * r) / 6));
      for (let k = 0; k < steps; k++) {
        const ang = (k / steps) * Math.PI * 2;
        const x = Math.round(c + Math.cos(ang) * r);
        const y = Math.round(c + Math.sin(ang) * r);
        if (ok(x, y)) return { x, y };
      }
    }
    // Запасной вариант: центр (поляна всё равно будет расчищена)
    return { x: c, y: c };
  }
}

function groundFor(t: TerrainSample, r: number, detail: number): number {
  switch (t.biome) {
    case Biome.deepWater:
      return TileId.deepWater;
    case Biome.water:
      return TileId.water;
    case Biome.beach:
      return TileId.sand;
    case Biome.plains:
      return r < 0.06 ? TileId.grassFlowers : r < 0.3 ? TileId.grass2 : TileId.grass;
    case Biome.forest:
      return r < 0.35 ? TileId.forestFloor : r < 0.6 ? TileId.grass2 : TileId.grass;
    case Biome.denseForest:
      return r < 0.75 ? TileId.forestFloor : TileId.grass2;
    case Biome.swamp:
      return detail > 0.35 ? TileId.bogWater : TileId.swampGround;
    case Biome.hills:
      return r < 0.15 ? TileId.dirt : TileId.hillGrass;
    case Biome.mountains:
      return TileId.rockGround;
    case Biome.snow:
      return r < 0.12 ? TileId.rockGround : TileId.snow;
    case Biome.wasteland:
      return r < 0.25 ? TileId.wasteCracked : TileId.wasteGround;
    default:
      return TileId.grass;
  }
}

/**
 * Объект в тайле: плотность зависит от биома. id + 1, 0 — пусто.
 * Новые объекты дописываются в конец таблиц: старые деревья и камни остаются на месте.
 */
function objectFor(t: TerrainSample, r: number, ground: number): number {
  const biome: BiomeId = t.biome;
  // Кувшинки на мелководье озёр и у берега
  if (ground === TileId.water && biome === Biome.water && t.h > H.sea - 0.012 && r < 0.02)
    return TileId.lily + 1;
  if (ground === TileId.water || ground === TileId.deepWater || ground === TileId.bogWater) return NO_OBJECT;
  const pick = (table: [number, number][]): number => {
    let acc = 0;
    for (const [p, id] of table) {
      acc += p;
      if (r < acc) return id + 1;
    }
    return NO_OBJECT;
  };
  switch (biome) {
    case Biome.plains:
      return pick([
        [0.015, TileId.tree],
        [0.025, TileId.bush],
        [0.004, TileId.rock],
        [0.004, TileId.berryBush],
        [0.006, TileId.herbPlant],
        [0.002, TileId.stump],
        [0.0003, TileId.statue],
        [0.02, TileId.wildflowers],
        [0.025, TileId.tallGrass],
      ]);
    case Biome.forest:
      return pick([
        [0.13, TileId.tree],
        [0.02, TileId.pine],
        [0.04, TileId.bush],
        [0.008, TileId.berryBush],
        [0.01, TileId.stump],
        [0.006, TileId.fallenLog],
        [0.006, TileId.mushrooms],
        [0.004, TileId.herbPlant],
        [0.012, TileId.wildflowers],
        [0.002, TileId.anthill],
      ]);
    case Biome.denseForest:
      return pick([
        [0.2, TileId.tree],
        [0.08, TileId.pine],
        [0.03, TileId.bush],
        [0.012, TileId.mushrooms],
        [0.008, TileId.fallenLog],
        [0.006, TileId.stump],
        [0.003, TileId.web],
        [0.002, TileId.anthill],
      ]);
    case Biome.swamp:
      return pick([
        [0.04, TileId.deadTree],
        [0.1, TileId.reeds],
        [0.02, TileId.tree],
        [0.01, TileId.mushrooms],
        [0.008, TileId.herbPlant],
        [0.002, TileId.bones],
        [0.06, TileId.tallGrass],
      ]);
    case Biome.hills:
      return pick([
        [0.03, TileId.rock],
        [0.03, TileId.pine],
        [0.03, TileId.bush],
        [0.006, TileId.herbPlant],
        [0.004, TileId.oreVein],
        [0.004, TileId.berryBush],
        [0.003, TileId.stump],
        [0.0004, TileId.statue],
        [0.015, TileId.tallGrass],
        [0.01, TileId.wildflowers],
        [0.002, TileId.cairn],
      ]);
    case Biome.mountains:
      return pick([
        [0.1, TileId.boulder],
        [0.04, TileId.pine],
        [0.03, TileId.rock],
        [0.01, TileId.oreVein],
        [0.002, TileId.crystal],
        [0.004, TileId.cairn],
      ]);
    case Biome.snow:
      return pick([
        [0.05, TileId.snowPine],
        [0.04, TileId.boulder],
        [0.02, TileId.iceRock],
        [0.002, TileId.crystal],
        [0.04, TileId.snowdrift],
        [0.001, TileId.cairn],
      ]);
    case Biome.wasteland:
      return pick([
        [0.04, TileId.deadBush],
        [0.02, TileId.rock],
        [0.008, TileId.deadTree],
        [0.015, TileId.cactus],
        [0.006, TileId.bones],
        [0.002, TileId.oreVein],
        [0.0015, TileId.ribcage],
      ]);
    case Biome.beach:
      // Выброшенные бревна и камни
      return pick([
        [0.003, TileId.fallenLog],
        [0.003, TileId.rock],
        [0.002, TileId.bones],
        [0.012, TileId.shells],
      ]);
    default:
      return NO_OBJECT;
  }
}
