import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { CHUNK, chunkKey, NO_OBJECT, WORLD_CHUNKS } from '../world/chunk';
import type { TileWorld } from '../world/TileWorld';
import { decorAt, EDGE, edgeTile, groundLook, groupOf, type GroundLook } from '../art/terrain';

interface BuiltChunk {
  cx: number;
  cy: number;
  map: Phaser.Tilemaps.Tilemap;
  /** Стыки земли: отдельная карта с тайлами 8×8. */
  edges: Phaser.Tilemaps.Tilemap;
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
    private store: TileWorld,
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
        c.edges.destroy();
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
    const ox = cx * CHUNK_PX;
    const oy = cy * CHUNK_PX;
    const map = this.scene.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: CHUNK, height: CHUNK });
    const ts = map.addTilesetImage(TEX.tiles, TEX.tiles, TILE, TILE, 0, 0);
    if (!ts) throw new Error('Тайлсет не создан');
    const ground = map.createBlankLayer('g', ts, ox, oy);
    const decor = map.createBlankLayer('d', ts, ox, oy);
    const objects = map.createBlankLayer('o', ts, ox, oy);
    if (!ground || !decor || !objects) throw new Error('Слой чанка не создан');
    const g: number[][] = [];
    const dc: number[][] = [];
    const o: number[][] = [];
    const looks: GroundLook[] = [];
    const decorLooks: (GroundLook | null)[] = [];
    for (let y = 0; y < CHUNK; y++) {
      const gr: number[] = [];
      const dr: number[] = [];
      const orow: number[] = [];
      for (let x = 0; x < CHUNK; x++) {
        const i = y * CHUNK + x;
        const gid = data.ground[i] as number;
        const look = groundLook(gid, cx * CHUNK + x, cy * CHUNK + y);
        looks.push(look);
        gr.push(look.index);
        const ob = data.objects[i] as number;
        orow.push(ob === NO_OBJECT ? -1 : ob - 1);
        const dl = decorAt(gid, ob !== NO_OBJECT, cx * CHUNK + x, cy * CHUNK + y);
        decorLooks.push(dl);
        dr.push(dl ? dl.index : -1);
      }
      g.push(gr);
      dc.push(dr);
      o.push(orow);
    }
    ground.putTilesAt(g, 0, 0, false);
    decor.putTilesAt(dc, 0, 0, false);
    objects.putTilesAt(o, 0, 0, false);
    // Отражения: одна и та же текстура не повторяется сеткой
    for (let y = 0; y < CHUNK; y++)
      for (let x = 0; x < CHUNK; x++) {
        const look = looks[y * CHUNK + x];
        const t = ground.layer.data[y]?.[x];
        if (t && look) {
          t.flipX = look.flipX;
          t.flipY = look.flipY;
        }
        const dl = decorLooks[y * CHUNK + x];
        const td = decor.layer.data[y]?.[x];
        if (td && dl) td.flipX = dl.flipX;
      }
    ground.setDepth(-10);
    decor.setDepth(-8);
    objects.setDepth(-5);
    const edges = this.buildEdges(cx, cy, data.ground);
    this.built.set(chunkKey(cx, cy), { cx, cy, map, edges });
  }

  /** Слой стыков: на каждую четверть клетки — край соседней земли старшей группы. */
  private buildEdges(cx: number, cy: number, groundIds: Uint8Array): Phaser.Tilemaps.Tilemap {
    const S = CHUNK + 2;
    const groups = new Int8Array(S * S);
    for (let y = -1; y <= CHUNK; y++)
      for (let x = -1; x <= CHUNK; x++) {
        const inside = x >= 0 && y >= 0 && x < CHUNK && y < CHUNK;
        // Соседние чанки читаются через хранилище: стыки продолжаются через границу
        const id = inside
          ? (groundIds[y * CHUNK + x] as number)
          : this.store.groundAt(cx * CHUNK + x, cy * CHUNK + y);
        groups[(y + 1) * S + x + 1] = groupOf(id);
      }
    const G = (x: number, y: number) => groups[(y + 1) * S + x + 1] as number;
    const rows: number[][] = [];
    for (let y = 0; y < CHUNK * 2; y++) rows.push(new Array<number>(CHUNK * 2).fill(-1));
    for (let y = 0; y < CHUNK; y++)
      for (let x = 0; x < CHUNK; x++) {
        const gc = G(x, y);
        if (gc < 0) continue;
        for (let q = 0; q < 4; q++) {
          const hx = q & 1 ? 1 : -1;
          const vy = q & 2 ? 1 : -1;
          const e = edgeTile(gc, G(x + hx, y), G(x, y + vy), G(x + hx, y + vy), q);
          if (e >= 0) (rows[y * 2 + (q >> 1)] as number[])[x * 2 + (q & 1)] = e;
        }
      }
    const map = this.scene.make.tilemap({
      tileWidth: EDGE,
      tileHeight: EDGE,
      width: CHUNK * 2,
      height: CHUNK * 2,
    });
    const ts = map.addTilesetImage(TEX.edges, TEX.edges, EDGE, EDGE, 0, 0);
    if (!ts) throw new Error('Тайлсет стыков не создан');
    const layer = map.createBlankLayer('e', ts, cx * CHUNK_PX, cy * CHUNK_PX);
    if (!layer) throw new Error('Слой стыков не создан');
    layer.putTilesAt(rows, 0, 0, false);
    layer.setDepth(-9);
    return map;
  }

  /** Обновить объект в построенном чанке (-1 — убрать). */
  setObject(tx: number, ty: number, id: number): void {
    const cx = Math.floor(tx / CHUNK);
    const cy = Math.floor(ty / CHUNK);
    const c = this.built.get(chunkKey(cx, cy));
    if (!c) return;
    const lx = tx - cx * CHUNK;
    const ly = ty - cy * CHUNK;
    if (id < 0) c.map.removeTileAt(lx, ly, true, false, 'o');
    else c.map.putTileAt(id, lx, ly, false, 'o');
  }

  destroy(): void {
    for (const c of this.built.values()) {
      c.map.destroy();
      c.edges.destroy();
    }
    this.built.clear();
  }
}
