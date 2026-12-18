import Phaser from 'phaser';
import { PALETTE, type PaletteKey } from '../art/palette';
import { MINIMAP_COLOR } from '../art/tiles';
import { CHUNK, NO_OBJECT, tileToChunk, type ChunkData } from '../world/chunk';
import type { TileWorld } from '../world/TileWorld';
import type { Explored } from '../world/Explored';
import type { MapPin } from '../systems/mapPins';
import { PIN_COLOR } from './MapPanel';

/** Сколько тайлов по стороне показывает мини-карта. */
export const MINIMAP_TILES = 64;
const TEX_KEY = 'minimap';

function rgb(key: PaletteKey): [number, number, number] {
  const c = PALETTE[key];
  return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
}

/** Мини-карта в углу: тайлы вокруг героя, неисследованное скрыто туманом. */
export class Minimap {
  private tex: Phaser.Textures.CanvasTexture;
  private image: Phaser.GameObjects.Image;
  private frame: Phaser.GameObjects.Graphics;
  private colors: [number, number, number][] = [];
  private fog = rgb('fog');
  private marker = rgb('mapPlayer');
  private outline = rgb('outline');
  private goal = rgb('zoneEdge');
  /** Цель поручения в тайлах (метка на краю, если далеко). */
  private target: { x: number; y: number } | null = null;
  /** Метки игрока; null — не показывать (подземелье). */
  private pins: readonly MapPin[] | null = null;

  constructor(
    scene: Phaser.Scene,
    private store: TileWorld,
    private explored: Explored,
  ) {
    if (scene.textures.exists(TEX_KEY)) scene.textures.remove(TEX_KEY);
    const tex = scene.textures.createCanvas(TEX_KEY, MINIMAP_TILES, MINIMAP_TILES);
    if (!tex) throw new Error('Не удалось создать текстуру мини-карты');
    this.tex = tex;
    for (let i = 0; i < 256; i++) {
      const key = MINIMAP_COLOR[i];
      this.colors.push(key ? rgb(key) : this.fog);
    }
    this.frame = scene.add.graphics().setDepth(14);
    this.image = scene.add.image(0, 0, TEX_KEY).setOrigin(0, 0).setDepth(15);
  }

  /** Правый верхний угол с учётом безопасной зоны. Масштаб целый. */
  /** leftReserved — занятая слева ширина (ряд кнопок), чтобы карта на узком экране его не перекрывала. */
  layout(
    w: number,
    u: number,
    safeTop: number,
    safeRight: number,
    leftReserved = 0,
  ): { x: number; y: number; size: number } {
    const fit = w - safeRight - leftReserved - 12 * u;
    const want = Math.min(112 * u, fit);
    const scale = Math.max(
      1,
      want >= 112 * u ? Math.round(want / MINIMAP_TILES) : Math.floor(want / MINIMAP_TILES),
    );
    const size = MINIMAP_TILES * scale;
    const pad = Math.round(10 * u);
    const x = Math.round(w - safeRight - pad - size);
    const y = Math.round(safeTop + pad);
    this.image.setPosition(x, y).setScale(scale);
    const b = Math.max(2, Math.round(2 * u));
    this.frame.clear();
    this.frame.fillStyle(PALETTE.uiBorder, 1).fillRect(x - b, y - b, size + b * 2, size + b * 2);
    this.frame.fillStyle(PALETTE.outline, 1).fillRect(x - 1, y - 1, size + 2, size + 2);
    return { x, y, size };
  }

  /** Перерисовка вокруг тайла героя. */
  redraw(px: number, py: number): void {
    const ctx = this.tex.getContext();
    const img = ctx.createImageData(MINIMAP_TILES, MINIMAP_TILES);
    const d = img.data;
    const half = MINIMAP_TILES / 2;
    let chunk: ChunkData | null = null;
    for (let y = 0; y < MINIMAP_TILES; y++) {
      for (let x = 0; x < MINIMAP_TILES; x++) {
        const tx = px - half + x;
        const ty = py - half + y;
        let c = this.fog;
        if (this.explored.isExplored(tx, ty)) {
          const cx = tileToChunk(tx);
          const cy = tileToChunk(ty);
          if (!chunk || chunk.cx !== cx || chunk.cy !== cy) chunk = this.store.get(cx, cy);
          const i = (ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK);
          const o = chunk.objects[i] as number;
          c = this.colors[o !== NO_OBJECT ? o - 1 : (chunk.ground[i] as number)] ?? this.fog;
        }
        const k = (y * MINIMAP_TILES + x) * 4;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
        d[k + 3] = 255;
      }
    }
    // Цель поручения: ромб, прижатый к краю карты, если вне её
    const tg = this.target;
    if (tg) {
      const lim = half - 3;
      let dx = tg.x - px;
      let dy = tg.y - py;
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      if (m > lim) {
        dx = Math.round((dx / m) * lim);
        dy = Math.round((dy / m) * lim);
      }
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++) {
          const r = Math.abs(x) + Math.abs(y);
          if (r > 2) continue;
          const k = ((half + dy + y) * MINIMAP_TILES + half + dx + x) * 4;
          const c = r === 2 ? this.outline : this.goal;
          d[k] = c[0];
          d[k + 1] = c[1];
          d[k + 2] = c[2];
        }
    }
    // Метки игрока: точки 3×3 своего цвета с контуром
    for (const p of this.pins ?? []) {
      const dx = p.x - px;
      const dy = p.y - py;
      if (Math.abs(dx) > half - 3 || Math.abs(dy) > half - 3) continue;
      const pc = rgb(PIN_COLOR[p.kind]);
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++) {
          const edge = Math.abs(x) === 2 || Math.abs(y) === 2;
          const k = ((half + dy + y) * MINIMAP_TILES + half + dx + x) * 4;
          const c = edge ? this.outline : pc;
          d[k] = c[0];
          d[k + 1] = c[1];
          d[k + 2] = c[2];
        }
    }
    // Метка героя: 3×3 с контуром
    for (let y = -2; y <= 2; y++)
      for (let x = -2; x <= 2; x++) {
        const edge = Math.abs(x) === 2 || Math.abs(y) === 2;
        if (edge && Math.abs(x) === 2 && Math.abs(y) === 2) continue;
        const k = ((half + y) * MINIMAP_TILES + half + x) * 4;
        const c = edge ? this.outline : this.marker;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
      }
    ctx.putImageData(img, 0, 0);
    this.tex.refresh();
  }

  /** Цель поручения в тайлах или null. true — изменилась. */
  setTarget(t: { x: number; y: number } | null): boolean {
    const same =
      (t === null && this.target === null) ||
      (t && this.target && t.x === this.target.x && t.y === this.target.y);
    if (same) return false;
    this.target = t;
    return true;
  }

  setPins(pins: readonly MapPin[] | null): void {
    this.pins = pins;
  }

  /** Другой мир (подземелье) со своим туманом. */
  setWorld(store: TileWorld, explored: Explored): void {
    this.store = store;
    this.explored = explored;
  }

  setVisible(v: boolean): void {
    this.image.setVisible(v);
    this.frame.setVisible(v);
  }
}
