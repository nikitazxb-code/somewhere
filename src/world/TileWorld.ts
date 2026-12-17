import type { ChunkData } from './chunk';

/**
 * Тайловый мир: поверхность (ChunkStore) или подземелье (DungeonStore).
 * Системы движения, боя, отрисовки и мини-карта работают через этот интерфейс.
 */
export interface TileWorld {
  /** Данные чанка (генерируются по запросу). */
  get(cx: number, cy: number): ChunkData;
  groundAt(tx: number, ty: number): number;
  /** Объект в тайле (id тайла) или -1. */
  objectAt(tx: number, ty: number): number;
  biomeAt(tx: number, ty: number): number;
  isBlocked(tx: number, ty: number): boolean;
  /** Задерживает ли тайл снаряд. */
  blocksShot(tx: number, ty: number): boolean;
  /** Сколько чанков в кэше (отладка). */
  readonly size: number;
}
