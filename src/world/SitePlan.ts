import { TileId } from '../art/tiles';
import { Biome, H, type BiomeId } from './biomes';
import { CHUNK, chunkKey, NO_OBJECT, tileToChunk, WORLD_TILES, type ChunkData } from './chunk';
import { randomAt } from './rng';
import { findRoad, rasterizeRoad, type Box } from './roads';
import {
  layoutSite,
  QUEST_KINDS,
  SITE_RADIUS,
  type QuestKind,
  type Site,
  type SiteKind,
  type SiteLayout,
} from './siteLayout';

/** Что нужно от генератора: характеристики местности в тайле. */
export interface TerrainInfo {
  h: number;
  biome: BiomeId;
  river: number | null;
}
export type TerrainFn = (x: number, y: number) => TerrainInfo;

/** Ячейка сетки-кандидатов в тайлах: не больше одной площадки на ячейку. */
const CELL = 160;
/** Отступ кандидата от края ячейки: площадки соседних ячеек не пересекаются. */
const CELL_PAD = 36;
/** Площадки не ближе к краю мира (там океан). */
const WORLD_PAD = 48;
/** Дороги ведут к двум ближайшим деревням не дальше этого. */
const ROAD_MAX = 420;
/** Запас области поиска пути вокруг отрезка между деревнями. */
const ROAD_PAD = 40;

/** Сюжетные площадки в кольце вокруг старта (тайлы): осколки и Монолит. */
export const QUEST_RING = { min: 300, max: 900 };
const MONOLITH_RING = { min: 450, max: 1000 };
/** Попыток найти место сюжетной площадки. */
const QUEST_TRIES = 900;
/** Шаг грубой сетки сюжетной тропы (длинной, поэтому крупнее). */
const QUEST_ROAD_STEP = 8;
const QUEST_ROAD_PAD = 80;

/** Вероятности видов площадки в ячейке (остаток — пусто). */
const KIND_ROLL: [SiteKind, number][] = [
  ['village', 0.3],
  ['dungeon', 0.2],
  ['camp', 0.15],
  ['ruins', 0.12],
  ['tower', 0.07],
  ['shrine', 0.08],
];

const ALLOWED: Record<SiteKind, readonly BiomeId[]> = {
  village: [Biome.plains, Biome.forest, Biome.hills],
  camp: [Biome.plains, Biome.forest, Biome.denseForest, Biome.hills, Biome.wasteland],
  ruins: [
    Biome.plains,
    Biome.forest,
    Biome.denseForest,
    Biome.hills,
    Biome.wasteland,
    Biome.swamp,
    Biome.mountains,
  ],
  tower: [Biome.plains, Biome.hills, Biome.wasteland, Biome.forest, Biome.mountains],
  shrine: [
    Biome.plains,
    Biome.forest,
    Biome.denseForest,
    Biome.hills,
    Biome.swamp,
    Biome.snow,
    Biome.mountains,
  ],
  dungeon: [Biome.hills, Biome.mountains, Biome.wasteland, Biome.denseForest, Biome.swamp, Biome.forest],
  boss_forest: [Biome.forest, Biome.denseForest],
  boss_wastes: [Biome.wasteland, Biome.mountains, Biome.hills],
  boss_swamp: [Biome.swamp],
  monolith: [Biome.snow, Biome.mountains, Biome.hills],
  farm: [Biome.plains, Biome.hills],
  graveyard: [Biome.plains, Biome.forest, Biome.hills, Biome.swamp, Biome.wasteland],
  stone_circle: [Biome.hills, Biome.plains, Biome.mountains, Biome.snow],
  shipwreck: [Biome.beach],
  witch_hut: [Biome.swamp, Biome.denseForest],
  mine: [Biome.mountains, Biome.hills],
  nest: [Biome.denseForest, Biome.forest],
  oasis: [Biome.wasteland],
  cabin: [Biome.snow, Biome.mountains, Biome.forest],
  treasure: [
    Biome.plains,
    Biome.forest,
    Biome.denseForest,
    Biome.hills,
    Biome.mountains,
    Biome.snow,
    Biome.wasteland,
    Biome.beach,
    Biome.swamp,
  ],
};

/**
 * Малые места: второй проход по своей сетке, после основных площадок
 * (номера старых площадок не меняются — сохранения остаются верными).
 * Вид выбирается по биому в точке, вес — насколько часто.
 */
const MINOR_CELL = 96;
const MINOR_PAD = 10;
/** Доля ячеек малой сетки, где пробуем поставить место. */
const MINOR_DENSITY = 0.6;
const MINOR_WEIGHT: [SiteKind, number][] = [
  ['farm', 3],
  ['graveyard', 1.5],
  ['stone_circle', 2],
  ['shipwreck', 6],
  ['witch_hut', 3],
  ['mine', 3],
  ['nest', 2],
  ['oasis', 4],
  ['cabin', 3],
  ['treasure', 1],
];
/** Виды площадок, которые накладываются под дорогами (дорога сквозь них проходит). */
export const MINOR_KINDS: ReadonlySet<SiteKind> = new Set(MINOR_WEIGHT.map(([k]) => k));

/** Если нужного биома в кольце нет, годится любая суша (площадка сама стелет свою землю). */
const ANY_LAND: readonly BiomeId[] = [
  Biome.plains,
  Biome.forest,
  Biome.denseForest,
  Biome.swamp,
  Biome.hills,
  Biome.mountains,
  Biome.snow,
  Biome.wasteland,
  Biome.beach,
];

export interface RoadEdge {
  a: number;
  b: number;
  /** Сюжетная тропа: проходит везде (через воду — мостом), шаг сетки крупнее. */
  quest?: boolean;
}

/**
 * План построек мира: площадки по сетке-кандидатам, дороги между деревнями.
 * Всё детерминировано от seed; дороги считаются лениво, когда нужен чанк рядом.
 */
export class SitePlan {
  readonly sites: Site[] = [];
  readonly edges: RoadEdge[] = [];
  /** Деревня у старта (обучение и первая торговля). */
  readonly firstVillage: Site | null;
  /** Арены осколков и Монолит. */
  readonly quest = new Map<QuestKind, Site>();
  private siteChunks = new Map<number, number[]>();
  private edgeChunks = new Map<number, number[]>();
  private layouts = new Map<number, SiteLayout>();
  private paths = new Map<number, { x: number; y: number }[]>();

  constructor(
    private seed: number,
    private terrain: TerrainFn,
    spawn: { x: number; y: number },
    spawnClear: number,
  ) {
    const avoid = { x: spawn.x, y: spawn.y, r: spawnClear + 2 };
    this.firstVillage = this.placeNear('village', spawn, 26, 64, avoid);
    this.placeNear('dungeon', spawn, 70, 170, avoid);
    for (const kind of QUEST_KINDS) {
      const site = this.placeQuest(kind, spawn, avoid);
      if (site) this.quest.set(kind, site);
    }
    const cells = Math.floor(WORLD_TILES / CELL);
    for (let cy = 0; cy < cells; cy++)
      for (let cx = 0; cx < cells; cx++) {
        const roll = randomAt(seed, cx, cy, 901);
        let acc = 0;
        let kind: SiteKind | null = null;
        for (const [k, p] of KIND_ROLL) {
          acc += p;
          if (roll < acc) {
            kind = k;
            break;
          }
        }
        if (!kind) continue;
        for (let attempt = 0; attempt < 3; attempt++) {
          const x =
            cx * CELL + CELL_PAD + Math.floor(randomAt(seed, cx, cy, 910 + attempt) * (CELL - 2 * CELL_PAD));
          const y =
            cy * CELL + CELL_PAD + Math.floor(randomAt(seed, cx, cy, 920 + attempt) * (CELL - 2 * CELL_PAD));
          if (this.fits(kind, x, y, avoid)) {
            this.add(kind, x, y);
            break;
          }
        }
      }
    this.placeMinor(avoid);
    this.planRoads();
  }

  /** Малые места: на каждую ячейку до трёх попыток, вид — из подходящих биому точки. */
  private placeMinor(avoid: { x: number; y: number; r: number }): void {
    const seed = this.seed;
    const cells = Math.floor(WORLD_TILES / MINOR_CELL);
    const span = MINOR_CELL - 2 * MINOR_PAD;
    for (let cy = 0; cy < cells; cy++)
      for (let cx = 0; cx < cells; cx++) {
        if (randomAt(seed, cx, cy, 1901) >= MINOR_DENSITY) continue;
        for (let attempt = 0; attempt < 3; attempt++) {
          const x = cx * MINOR_CELL + MINOR_PAD + Math.floor(randomAt(seed, cx, cy, 1910 + attempt) * span);
          const y = cy * MINOR_CELL + MINOR_PAD + Math.floor(randomAt(seed, cx, cy, 1920 + attempt) * span);
          const biome = this.terrain(x, y).biome;
          const options = MINOR_WEIGHT.filter(([k]) => ALLOWED[k].includes(biome));
          if (options.length === 0) continue;
          const total = options.reduce((acc, [, w]) => acc + w, 0);
          let roll = randomAt(seed, cx, cy, 1930 + attempt) * total;
          let kind = options[0]?.[0] as SiteKind;
          for (const [k, w] of options) {
            roll -= w;
            if (roll < 0) {
              kind = k;
              break;
            }
          }
          if (this.fits(kind, x, y, avoid)) {
            this.add(kind, x, y);
            break;
          }
        }
      }
  }

  /** Подходит ли место: биом, суша без рек на всей площадке, не рядом с другими. */
  fits(
    kind: SiteKind,
    x: number,
    y: number,
    avoid: { x: number; y: number; r: number },
    biomes: readonly BiomeId[] = ALLOWED[kind],
  ): boolean {
    const r = SITE_RADIUS[kind];
    if (
      x < WORLD_PAD + r ||
      y < WORLD_PAD + r ||
      x > WORLD_TILES - WORLD_PAD - r ||
      y > WORLD_TILES - WORLD_PAD - r
    )
      return false;
    if (Math.hypot(x - avoid.x, y - avoid.y) < r + avoid.r) return false;
    const center = this.terrain(x, y);
    if (!biomes.includes(center.biome)) return false;
    for (const s of this.sites) if (Math.hypot(s.x - x, s.y - y) < s.r + r + 8) return false;
    const step = Math.max(2, Math.ceil(r / 3));
    for (let dy = -r; dy <= r; dy += step)
      for (let dx = -r; dx <= r; dx += step) {
        if (dx * dx + dy * dy > r * r) continue;
        const t = this.terrain(x + dx, y + dy);
        // Обломки корабля лежат у самой воды: отмель площадка насыпает сама
        if (kind === 'shipwreck') continue;
        if (t.river !== null || t.h < H.beach) return false;
        if (
          kind === 'village' &&
          (t.biome === Biome.swamp || t.biome === Biome.mountains || t.biome === Biome.snow)
        )
          return false;
      }
    return true;
  }

  /** Поиск места по кольцам вокруг точки (деревня у старта, первое подземелье). */
  private placeNear(
    kind: SiteKind,
    c: { x: number; y: number },
    rMin: number,
    rMax: number,
    avoid: { x: number; y: number; r: number },
  ): Site | null {
    for (let r = rMin; r <= rMax; r += 4) {
      const steps = Math.max(8, Math.floor((2 * Math.PI * r) / 8));
      const turn = randomAt(this.seed, r, steps, 930);
      for (let k = 0; k < steps; k++) {
        const a = ((k + turn) / steps) * Math.PI * 2;
        const x = Math.round(c.x + Math.cos(a) * r);
        const y = Math.round(c.y + Math.sin(a) * r);
        if (this.fits(kind, x, y, avoid)) return this.add(kind, x, y);
      }
    }
    return null;
  }

  /**
   * Сюжетная площадка в кольце вокруг старта: сначала в своём биоме, потом где угодно на суше.
   * Монолит ставится на самое высокое из подходящих мест.
   */
  private placeQuest(
    kind: QuestKind,
    c: { x: number; y: number },
    avoid: { x: number; y: number; r: number },
  ): Site | null {
    const ring = kind === 'monolith' ? MONOLITH_RING : QUEST_RING;
    const salt = 960 + QUEST_KINDS.indexOf(kind) * 4;
    for (const biomes of [ALLOWED[kind], ANY_LAND]) {
      let best: { x: number; y: number; h: number } | null = null;
      for (let i = 0; i < QUEST_TRIES; i++) {
        const a = randomAt(this.seed, i, 0, salt) * Math.PI * 2;
        const r = ring.min + randomAt(this.seed, i, 1, salt) * (ring.max - ring.min);
        const x = Math.round(c.x + Math.cos(a) * r);
        const y = Math.round(c.y + Math.sin(a) * r);
        if (!this.fits(kind, x, y, avoid, biomes)) continue;
        // Арены не рядом друг с другом: игрок обойдёт разные края мира
        if ([...this.quest.values()].some((q) => Math.hypot(q.x - x, q.y - y) < 160)) continue;
        if (kind !== 'monolith') return this.add(kind, x, y);
        const h = this.terrain(x, y).h;
        if (!best || h > best.h) best = { x, y, h };
      }
      if (best) return this.add(kind, best.x, best.y);
    }
    return null;
  }

  private add(kind: SiteKind, x: number, y: number): Site {
    const site: Site = { id: this.sites.length, kind, x, y, r: SITE_RADIUS[kind] };
    this.sites.push(site);
    // Индекс по чанкам: площадка вместе со штампом (с запасом на постройки)
    const pad = site.r + 2;
    for (let cy = tileToChunk(y - pad); cy <= tileToChunk(y + pad); cy++)
      for (let cx = tileToChunk(x - pad); cx <= tileToChunk(x + pad); cx++)
        push(this.siteChunks, chunkKey(cx, cy), site.id);
    return site;
  }

  private planRoads(): void {
    const villages = this.sites.filter((s) => s.kind === 'village');
    const seen = new Set<number>();
    for (const v of villages) {
      const near = villages
        .filter((o) => o !== v)
        .map((o) => ({ o, d: Math.hypot(o.x - v.x, o.y - v.y) }))
        .filter((e) => e.d <= ROAD_MAX)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2);
      for (const { o } of near) {
        const a = Math.min(v.id, o.id);
        const b = Math.max(v.id, o.id);
        const key = a * 100000 + b;
        if (seen.has(key)) continue;
        seen.add(key);
        this.addEdge({ a, b });
      }
    }
    // Сюжетные тропы: от первой деревни к каждой арене и к Монолиту (гарантия проходимости)
    const home = this.firstVillage;
    if (home) for (const q of this.quest.values()) this.addEdge({ a: home.id, b: q.id, quest: true });
  }

  private addEdge(edge: RoadEdge): void {
    const index = this.edges.length;
    this.edges.push(edge);
    const box = this.edgeBox(index);
    for (let cy = tileToChunk(box.y0); cy <= tileToChunk(box.y1); cy++)
      for (let cx = tileToChunk(box.x0); cx <= tileToChunk(box.x1); cx++)
        push(this.edgeChunks, chunkKey(cx, cy), index);
  }

  private edgeBox(index: number): Box {
    const e = this.edges[index] as RoadEdge;
    const a = this.sites[e.a] as Site;
    const b = this.sites[e.b] as Site;
    const pad = e.quest ? QUEST_ROAD_PAD : ROAD_PAD;
    return {
      x0: Math.max(0, Math.min(a.x, b.x) - pad),
      y0: Math.max(0, Math.min(a.y, b.y) - pad),
      x1: Math.min(WORLD_TILES - 1, Math.max(a.x, b.x) + pad),
      y1: Math.min(WORLD_TILES - 1, Math.max(a.y, b.y) + pad),
    };
  }

  /** Сюжетная тропа идёт где угодно: вода и снег просто дороже (там будет мост). */
  private questCost = (x: number, y: number): number => {
    const c = this.roadCost(x, y);
    if (Number.isFinite(c)) return c;
    const t = this.terrain(x, y);
    return t.biome === Biome.deepWater ? 30 : t.biome === Biome.water ? 14 : 5;
  };

  /** Стоимость шага дороги по местности: вода нельзя, река — мост подороже. */
  private roadCost = (x: number, y: number): number => {
    const t = this.terrain(x, y);
    if (t.river !== null) return 8;
    switch (t.biome) {
      case Biome.deepWater:
      case Biome.water:
      case Biome.snow:
        return Infinity;
      case Biome.mountains:
        return 6;
      case Biome.swamp:
        return 4;
      case Biome.denseForest:
        return 2.5;
      case Biome.hills:
      case Biome.wasteland:
        return 2;
      case Biome.forest:
        return 1.6;
      default:
        return 1;
    }
  };

  /** Тайлы дороги (лениво, с кэшем). Пустой список — дорогу не проложить. */
  roadTiles(index: number): { x: number; y: number }[] {
    const hit = this.paths.get(index);
    if (hit) return hit;
    const e = this.edges[index] as RoadEdge;
    const a = this.sites[e.a] as Site;
    const b = this.sites[e.b] as Site;
    const nodes = e.quest
      ? findRoad(a, b, this.edgeBox(index), this.questCost, QUEST_ROAD_STEP)
      : findRoad(a, b, this.edgeBox(index), this.roadCost);
    // Внутри деревень дорогу не рисуем: там свои улицы
    const tiles = nodes
      ? rasterizeRoad(nodes).filter(
          (t) => Math.hypot(t.x - a.x, t.y - a.y) > a.r - 1 && Math.hypot(t.x - b.x, t.y - b.y) > b.r - 1,
        )
      : [];
    this.paths.set(index, tiles);
    return tiles;
  }

  layout(site: Site): SiteLayout {
    let l = this.layouts.get(site.id);
    if (!l) {
      l = layoutSite(this.seed, site);
      this.layouts.set(site.id, l);
    }
    return l;
  }

  /** Площадки, чьи постройки задевают чанк. */
  sitesInChunk(cx: number, cy: number): Site[] {
    return (this.siteChunks.get(chunkKey(cx, cy)) ?? []).map((id) => this.sites[id] as Site);
  }

  /** Площадка, внутри которой тайл (с запасом pad), или null. */
  siteAt(tx: number, ty: number, pad = 0, kind?: SiteKind): Site | null {
    for (const s of this.sitesInChunk(tileToChunk(tx), tileToChunk(ty)))
      if ((!kind || s.kind === kind) && Math.hypot(s.x - tx, s.y - ty) <= s.r + pad) return s;
    return null;
  }

  /** Площадки в радиусе r тайлов от точки. */
  sitesNear(tx: number, ty: number, r: number): Site[] {
    const out: Site[] = [];
    const seen = new Set<number>();
    for (let cy = tileToChunk(ty - r); cy <= tileToChunk(ty + r); cy++)
      for (let cx = tileToChunk(tx - r); cx <= tileToChunk(tx + r); cx++)
        for (const s of this.sitesInChunk(cx, cy))
          if (!seen.has(s.id) && Math.hypot(s.x - tx, s.y - ty) <= r) {
            seen.add(s.id);
            out.push(s);
          }
    return out;
  }

  /** Наложить дороги и постройки на сгенерированный чанк. */
  apply(chunk: ChunkData): void {
    const bx = chunk.cx * CHUNK;
    const by = chunk.cy * CHUNK;
    const inside = (x: number, y: number) => x >= bx && y >= by && x < bx + CHUNK && y < by + CHUNK;
    const sites = this.sitesInChunk(chunk.cx, chunk.cy);
    const stamp = (site: Site) => {
      for (const c of this.layout(site).cells) {
        if (!inside(c.x, c.y)) continue;
        const i = (c.y - by) * CHUNK + (c.x - bx);
        if (c.g !== undefined) chunk.ground[i] = c.g;
        if (c.o !== undefined) chunk.objects[i] = c.o < 0 ? NO_OBJECT : c.o + 1;
      }
    };
    // Малые места под дорогами: дорога (и сюжетная тропа) через них всегда проходима
    for (const site of sites) if (MINOR_KINDS.has(site.kind)) stamp(site);
    for (const index of this.edgeChunks.get(chunkKey(chunk.cx, chunk.cy)) ?? [])
      for (const t of this.roadTiles(index)) {
        if (!inside(t.x, t.y)) continue;
        const i = (t.y - by) * CHUNK + (t.x - bx);
        const g = chunk.ground[i] as number;
        const wet =
          g === TileId.water || g === TileId.deepWater || g === TileId.ford || g === TileId.bogWater;
        chunk.ground[i] = wet ? TileId.bridge : TileId.road;
        chunk.objects[i] = NO_OBJECT;
      }
    for (const site of sites) if (!MINOR_KINDS.has(site.kind)) stamp(site);
  }
}

function push(map: Map<number, number[]>, key: number, v: number): void {
  const list = map.get(key);
  if (list) list.push(v);
  else map.set(key, [v]);
}
