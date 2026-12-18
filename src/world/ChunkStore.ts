import { CHUNK, chunkKey, NO_OBJECT, tileToChunk, WORLD_TILES, type ChunkData } from './chunk';
import { isBlockingTile, TileId } from '../art/tiles';
import type { Solid } from './collision';
import { shapeOf } from './shapes';
import type { WorldGen } from './WorldGen';

/** Кэш данных чанков с ограничением по количеству (LRU). */
export class ChunkStore {
  private cache = new Map<number, ChunkData>();
  /** Новый чанк сгенерирован (карта мира собирает по нему сводку). */
  onGenerated: ((c: ChunkData) => void) | null = null;
  /** Изменения мира поверх свежего чанка (собранные ягоды, руда). */
  patch: ((c: ChunkData) => void) | null = null;

  constructor(
    readonly gen: WorldGen,
    readonly capacity = 160,
  ) {}

  get size(): number {
    return this.cache.size;
  }

  has(cx: number, cy: number): boolean {
    return this.cache.has(chunkKey(cx, cy));
  }

  /** Данные чанка; генерирует при отсутствии. */
  get(cx: number, cy: number): ChunkData {
    const key = chunkKey(cx, cy);
    const hit = this.cache.get(key);
    if (hit) {
      // Переставляем в конец: самый свежий
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const data = this.gen.generateChunk(cx, cy);
    this.patch?.(data);
    this.cache.set(key, data);
    this.onGenerated?.(data);
    while (this.cache.size > this.capacity) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    return data;
  }

  /** Тайл земли; вне мира — глубокая вода. */
  groundAt(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return TileId.deepWater;
    const c = this.get(tileToChunk(tx), tileToChunk(ty));
    return c.ground[(ty - c.cy * CHUNK) * CHUNK + (tx - c.cx * CHUNK)] as number;
  }

  /** Объект в тайле (id тайла) или -1. */
  objectAt(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return -1;
    const c = this.get(tileToChunk(tx), tileToChunk(ty));
    const o = c.objects[(ty - c.cy * CHUNK) * CHUNK + (tx - c.cx * CHUNK)] as number;
    return o === NO_OBJECT ? -1 : o - 1;
  }

  /** Заменить объект в чанке, если он в памяти (-1 — убрать). */
  setObject(tx: number, ty: number, id: number): void {
    const cx = tileToChunk(tx);
    const cy = tileToChunk(ty);
    const c = this.cache.get(chunkKey(cx, cy));
    if (!c) return;
    c.objects[(ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)] = id < 0 ? NO_OBJECT : id + 1;
  }

  /** Биом в тайле; вне мира — глубокая вода (0). */
  biomeAt(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return 0;
    const c = this.get(tileToChunk(tx), tileToChunk(ty));
    return c.biome[(ty - c.cy * CHUNK) * CHUNK + (tx - c.cx * CHUNK)] as number;
  }

  /** Летит ли снаряд через тайл: над водой да, сквозь деревья и камни нет. */
  blocksShot(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return true;
    const o = this.objectAt(tx, ty);
    return o >= 0 && isBlockingTile(o);
  }

  solidAt(tx: number, ty: number): Solid {
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return true;
    if (isBlockingTile(this.groundAt(tx, ty))) return true;
    const o = this.objectAt(tx, ty);
    return o >= 0 && isBlockingTile(o) ? shapeOf(o) : false;
  }

  isBlocked(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return true;
    if (isBlockingTile(this.groundAt(tx, ty))) return true;
    const o = this.objectAt(tx, ty);
    return o >= 0 && isBlockingTile(o);
  }
}
