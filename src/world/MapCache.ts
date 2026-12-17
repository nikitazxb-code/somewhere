import { CHUNK, chunkKey, NO_OBJECT, type ChunkData } from './chunk';

/** Карта мира: одна точка на квадрат 4×4 тайла. */
export const MAP_STEP = 4;
export const MAP_SIDE = CHUNK / MAP_STEP;

/** Сводка чанка для карты: id тайла (объект важнее земли) в центре каждого квадрата. */
export function summarizeChunk(c: ChunkData): Uint8Array {
  const out = new Uint8Array(MAP_SIDE * MAP_SIDE);
  const half = MAP_STEP >> 1;
  for (let y = 0; y < MAP_SIDE; y++)
    for (let x = 0; x < MAP_SIDE; x++) {
      const i = (y * MAP_STEP + half) * CHUNK + x * MAP_STEP + half;
      const o = c.objects[i] as number;
      out[y * MAP_SIDE + x] = o !== NO_OBJECT ? o - 1 : (c.ground[i] as number);
    }
  return out;
}

/**
 * Сводки чанков для полноэкранной карты. 64 байта на чанк, не выгружаются;
 * мир не сохраняется — после загрузки сводки собираются заново по seed.
 */
export class MapCache {
  private data = new Map<number, Uint8Array>();

  add(c: ChunkData): void {
    this.data.set(chunkKey(c.cx, c.cy), summarizeChunk(c));
  }

  get(cx: number, cy: number): Uint8Array | undefined {
    return this.data.get(chunkKey(cx, cy));
  }

  get size(): number {
    return this.data.size;
  }
}
