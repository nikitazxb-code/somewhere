/** Размер чанка в тайлах. */
export const CHUNK = 32;
export const CHUNK_AREA = CHUNK * CHUNK;
/** Размер мира в тайлах (квадрат). */
export const WORLD_TILES = 4096;
export const WORLD_CHUNKS = WORLD_TILES / CHUNK;
/** В массиве объектов 0 означает «пусто», иначе id тайла + 1. */
export const NO_OBJECT = 0;

export interface ChunkData {
  cx: number;
  cy: number;
  ground: Uint8Array;
  objects: Uint8Array;
  biome: Uint8Array;
}

export function chunkKey(cx: number, cy: number): number {
  // Числовой ключ без строк: чанки лежат в [-1, WORLD_CHUNKS]
  return (cy + 1) * (WORLD_CHUNKS + 2) + (cx + 1);
}

export function tileToChunk(t: number): number {
  return Math.floor(t / CHUNK);
}

export function inWorld(tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < WORLD_TILES && ty < WORLD_TILES;
}
