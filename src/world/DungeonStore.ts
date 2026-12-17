import { isBlockingTile, TileId } from '../art/tiles';
import type { Solid } from './collision';
import { shapeOf } from './shapes';
import { CHUNK, CHUNK_AREA, NO_OBJECT, type ChunkData } from './chunk';
import type { DungeonPlan } from './dungeon';
import type { TileWorld } from './TileWorld';

/** Подземелье как тайловый мир: несколько готовых чанков, вокруг пустота. */
export class DungeonStore implements TileWorld {
  private chunks = new Map<string, ChunkData>();
  private voidChunk: ChunkData | null = null;

  constructor(readonly plan: DungeonPlan) {}

  get size(): number {
    return this.chunks.size;
  }

  get(cx: number, cy: number): ChunkData {
    const S = this.plan.size;
    if (cx < 0 || cy < 0 || cx * CHUNK >= S || cy * CHUNK >= S) return this.emptyChunk(cx, cy);
    const key = `${cx},${cy}`;
    let c = this.chunks.get(key);
    if (!c) {
      const ground = new Uint8Array(CHUNK_AREA);
      const objects = new Uint8Array(CHUNK_AREA);
      for (let y = 0; y < CHUNK; y++)
        for (let x = 0; x < CHUNK; x++) {
          const src = (cy * CHUNK + y) * S + cx * CHUNK + x;
          ground[y * CHUNK + x] = this.plan.ground[src] as number;
          objects[y * CHUNK + x] = this.plan.objects[src] as number;
        }
      c = { cx, cy, ground, objects, biome: new Uint8Array(CHUNK_AREA) };
      this.chunks.set(key, c);
    }
    return c;
  }

  /** Пустота за пределами подземелья (один общий массив на все такие чанки). */
  private emptyChunk(cx: number, cy: number): ChunkData {
    if (!this.voidChunk)
      this.voidChunk = {
        cx: 0,
        cy: 0,
        ground: new Uint8Array(CHUNK_AREA).fill(TileId.void),
        objects: new Uint8Array(CHUNK_AREA).fill(NO_OBJECT),
        biome: new Uint8Array(CHUNK_AREA),
      };
    return { ...this.voidChunk, cx, cy };
  }

  private inside(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.plan.size && ty < this.plan.size;
  }

  groundAt(tx: number, ty: number): number {
    return this.inside(tx, ty) ? (this.plan.ground[ty * this.plan.size + tx] as number) : TileId.void;
  }

  objectAt(tx: number, ty: number): number {
    if (!this.inside(tx, ty)) return -1;
    const o = this.plan.objects[ty * this.plan.size + tx] as number;
    return o === NO_OBJECT ? -1 : o - 1;
  }

  biomeAt(): number {
    return 0;
  }

  solidAt(tx: number, ty: number): Solid {
    if (!this.inside(tx, ty)) return true;
    if (isBlockingTile(this.groundAt(tx, ty))) return true;
    const o = this.objectAt(tx, ty);
    return o >= 0 && isBlockingTile(o) ? shapeOf(o) : false;
  }

  isBlocked(tx: number, ty: number): boolean {
    if (!this.inside(tx, ty)) return true;
    if (isBlockingTile(this.groundAt(tx, ty))) return true;
    const o = this.objectAt(tx, ty);
    return o >= 0 && isBlockingTile(o);
  }

  blocksShot(tx: number, ty: number): boolean {
    if (!this.inside(tx, ty)) return true;
    const o = this.objectAt(tx, ty);
    return (o >= 0 && isBlockingTile(o)) || this.groundAt(tx, ty) === TileId.void;
  }
}
