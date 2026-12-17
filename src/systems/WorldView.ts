import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { CHUNK, chunkKey, NO_OBJECT, WORLD_CHUNKS } from '../world/chunk';
import type { ChunkStore } from '../world/ChunkStore';

interface BuiltChunk {
  cx: number;
  cy: number;
  map: Phaser.Tilemaps.Tilemap;
}

export interface ChunkRange {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const CHUNK_PX = CHUNK * TILE;
/** Запас загрузки вокруг видимой области и порог выгрузки (в чанках). */
const LOAD_MARGIN = 1;
const UNLOAD_MARGIN = 2;

/** Видимая область в чанках с запасом, обрезанная по миру (+1 чанк океана за краем). */
export function chunkRange(view: Phaser.Geom.Rectangle, margin: number): ChunkRange {
  const clampC = (v: number) => Math.max(-1, Math.min(WORLD_CHUNKS, v));
  return {
    x0: clampC(Math.floor(view.x / CHUNK_PX) - margin),
    y0: clampC(Math.floor(view.y / CHUNK_PX) - margin),
    x1: clampC(Math.floor((view.right - 1) / CHUNK_PX) + margin),
    y1: clampC(Math.floor((view.bottom - 1) / CHUNK_PX) + margin),
  };
}

/**
 * Отрисовка чанков тайлмапами. Догружает ближние чанки с бюджетом времени на кадр,
 * дальние выгружает. Число загруженных чанков ограничено размером экрана.
 */
export class WorldView {
  private built = new Map<number, BuiltChunk>();
  private visible: ChunkRange = { x0: 0, y0: 0, x1: -1, y1: -1 };

  constructor(
    private scene: Phaser.Scene,
    private store: ChunkStore,
  ) {}

  get loadedCount(): number {
    return this.built.size;
  }

  loadedChunks(): { cx: number; cy: number }[] {
    return [...this.built.values()].map(({ cx, cy }) => ({ cx, cy }));
  }

  /**
   * Видимые чанки строятся всегда (иначе дыры), запасные — пока не вышел бюджет.
   * Возвращает число построенных за вызов.
   */
  update(view: Phaser.Geom.Rectangle, budgetMs = 4): number {
    const start = performance.now();
    this.visible = chunkRange(view, 0);
    const want = chunkRange(view, LOAD_MARGIN);
    const keep = chunkRange(view, UNLOAD_MARGIN);

    for (const [key, c] of this.built) {
      if (c.cx < keep.x0 || c.cx > keep.x1 || c.cy < keep.y0 || c.cy > keep.y1) {
        c.map.destroy();
        this.built.delete(key);
      }
    }

    const ccx = (view.centerX / CHUNK_PX) | 0;
    const ccy = (view.centerY / CHUNK_PX) | 0;
    const todo: { cx: number; cy: number; d: number; vis: boolean }[] = [];
    for (let cy = want.y0; cy <= want.y1; cy++)
      for (let cx = want.x0; cx <= want.x1; cx++) {
        if (this.built.has(chunkKey(cx, cy))) continue;
        const vis =
          cx >= this.visible.x0 && cx <= this.visible.x1 && cy >= this.visible.y0 && cy <= this.visible.y1;
        todo.push({ cx, cy, d: Math.hypot(cx - ccx, cy - ccy), vis });
      }
    todo.sort((a, b) => Number(b.vis) - Number(a.vis) || a.d - b.d);

    let count = 0;
    for (const t of todo) {
      if (!t.vis && performance.now() - start > budgetMs) break;
      this.build(t.cx, t.cy);
      count++;
    }
    return count;
  }

  private build(cx: number, cy: number): void {
    const data = this.store.get(cx, cy);
    const map = this.scene.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: CHUNK, height: CHUNK });
    const ts = map.addTilesetImage(TEX.tiles, TEX.tiles, TILE, TILE, 0, 0);
    if (!ts) throw new Error('Тайлсет не создан');
    const ground = map.createBlankLayer('g', ts, cx * CHUNK_PX, cy * CHUNK_PX);
    const objects = map.createBlankLayer('o', ts, cx * CHUNK_PX, cy * CHUNK_PX);
    if (!ground || !objects) throw new Error('Слой чанка не создан');
    const g: number[][] = [];
    const o: number[][] = [];
    for (let y = 0; y < CHUNK; y++) {
      const gr: number[] = [];
      const orow: number[] = [];
      for (let x = 0; x < CHUNK; x++) {
        const i = y * CHUNK + x;
        gr.push(data.ground[i] as number);
        const ob = data.objects[i] as number;
        orow.push(ob === NO_OBJECT ? -1 : ob - 1);
      }
      g.push(gr);
      o.push(orow);
    }
    ground.putTilesAt(g, 0, 0, false);
    objects.putTilesAt(o, 0, 0, false);
    ground.setDepth(-10);
    objects.setDepth(-5);
    this.built.set(chunkKey(cx, cy), { cx, cy, map });
  }

  destroy(): void {
    for (const c of this.built.values()) c.map.destroy();
    this.built.clear();
  }
}
