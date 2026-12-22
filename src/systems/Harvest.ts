// Собирательство: ягоды, травы, грибы, руда и кристаллы на поверхности.
// Собранное место помнится до отрастания (изменение относительно seed, в сохранении).
import { TILE, TileId } from '../art/tiles';
import { CHUNK, NO_OBJECT, tileToChunk, WORLD_TILES, type ChunkData } from '../world/chunk';
import { DAY_SECONDS } from './dayNight';
import type { Interactable } from './interact';

export interface HarvestDef {
  /** Таблица из data/loot.json. */
  table: string;
  hint: string;
  /** Что остаётся после сбора (id тайла) или -1 — ничего. */
  left: number;
}

export const HARVEST: Readonly<Record<number, HarvestDef>> = {
  [TileId.berryBush]: { table: 'harvest_berry', hint: 'hint.harvest.berry', left: TileId.bush },
  [TileId.herbPlant]: { table: 'harvest_herb', hint: 'hint.harvest.herb', left: -1 },
  [TileId.mushrooms]: { table: 'harvest_mushroom', hint: 'hint.harvest.mushroom', left: -1 },
  [TileId.oreVein]: { table: 'harvest_ore', hint: 'hint.harvest.ore', left: TileId.rock },
  [TileId.crystal]: { table: 'harvest_crystal', hint: 'hint.harvest.crystal', left: TileId.rock },
  [TileId.shells]: { table: 'harvest_shell', hint: 'hint.harvest.shell', left: -1 },
};

/** Через сколько игровых секунд место отрастает. */
export const REGROW_SECONDS = DAY_SECONDS * 1.5;
/** Предел записей: старые отбрасываются (место просто отрастёт раньше). */
export const MAX_SPOTS = 600;
const CHECK_INTERVAL = 4;

interface Spot {
  x: number;
  y: number;
  /** Исходный тайл объекта. */
  orig: number;
  /** Игровое время, когда отрастёт. */
  until: number;
}

/** Доступ к тайлам поверхности. */
export interface HarvestWorld {
  objectAt(tx: number, ty: number): number;
  /** Поменять объект в чанке в памяти и на экране (-1 — убрать); чанка нет в памяти — ничего. */
  setObject(tx: number, ty: number, id: number): void;
}

export class Harvest {
  private spots = new Map<number, Spot>();
  private acc = 0;

  constructor(
    private world: HarvestWorld,
    private now: () => number,
    /** Собрано: таблица лута и точка в пикселях. */
    private onHarvest: (table: string, x: number, y: number) => void,
  ) {}

  private static key(x: number, y: number): number {
    return y * WORLD_TILES + x;
  }

  get size(): number {
    return this.spots.size;
  }

  /** Наложить собранные места на только что сгенерированный чанк. */
  patch(chunk: ChunkData): void {
    if (this.spots.size === 0) return;
    const bx = chunk.cx * CHUNK;
    const by = chunk.cy * CHUNK;
    const t = this.now();
    for (const s of this.spots.values()) {
      if (s.until <= t || tileToChunk(s.x) !== chunk.cx || tileToChunk(s.y) !== chunk.cy) continue;
      const i = (s.y - by) * CHUNK + (s.x - bx);
      if (chunk.objects[i] !== s.orig + 1) continue;
      const left = HARVEST[s.orig]?.left ?? -1;
      chunk.objects[i] = left < 0 ? NO_OBJECT : left + 1;
    }
  }

  /** Собираемое рядом с героем (3×3 тайла вокруг). */
  interactables(px: number, py: number): Interactable[] {
    const out: Interactable[] = [];
    const cx = Math.floor(px / TILE);
    const cy = Math.floor(py / TILE);
    for (let y = cy - 1; y <= cy + 1; y++)
      for (let x = cx - 1; x <= cx + 1; x++) {
        const o = this.world.objectAt(x, y);
        const def = o >= 0 ? HARVEST[o] : undefined;
        if (!def) continue;
        out.push({
          x: (x + 0.5) * TILE,
          y: (y + 0.7) * TILE,
          reach: 22,
          hint: def.hint,
          act: () => this.harvest(x, y),
        });
      }
    return out;
  }

  harvest(x: number, y: number): boolean {
    const o = this.world.objectAt(x, y);
    const def = o >= 0 ? HARVEST[o] : undefined;
    if (!def) return false;
    const key = Harvest.key(x, y);
    this.spots.delete(key);
    this.spots.set(key, { x, y, orig: o, until: this.now() + REGROW_SECONDS });
    // Самые старые записи (первые в Map) уходят первыми
    while (this.spots.size > MAX_SPOTS) {
      const first = this.spots.keys().next().value;
      if (first === undefined) break;
      this.restore(first);
    }
    this.world.setObject(x, y, def.left);
    this.onHarvest(def.table, (x + 0.5) * TILE, (y + 0.5) * TILE);
    return true;
  }

  private restore(key: number): void {
    const s = this.spots.get(key);
    if (!s) return;
    this.spots.delete(key);
    const left = HARVEST[s.orig]?.left ?? -1;
    const cur = this.world.objectAt(s.x, s.y);
    if (cur === left) this.world.setObject(s.x, s.y, s.orig);
  }

  /** Отрастание: проверка раз в несколько секунд. */
  update(dt: number): void {
    this.acc += dt;
    if (this.acc < CHECK_INTERVAL) return;
    this.acc = 0;
    const t = this.now();
    for (const [key, s] of [...this.spots]) if (s.until <= t) this.restore(key);
  }

  /** Плоский список [x, y, тайл, до-когда, ...] для сохранения. */
  toSave(): number[] {
    const out: number[] = [];
    for (const s of this.spots.values()) out.push(s.x, s.y, s.orig, Math.ceil(s.until));
    return out;
  }

  load(list: readonly number[]): void {
    this.spots.clear();
    for (let i = 0; i + 3 < list.length; i += 4) {
      const [x, y, orig, until] = list.slice(i, i + 4) as [number, number, number, number];
      if (!HARVEST[orig] || x < 0 || y < 0 || x >= WORLD_TILES || y >= WORLD_TILES) continue;
      this.spots.set(Harvest.key(x, y), { x, y, orig, until });
    }
    while (this.spots.size > MAX_SPOTS) {
      const first = this.spots.keys().next().value;
      if (first === undefined) break;
      this.spots.delete(first);
    }
  }
}
