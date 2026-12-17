import Phaser from 'phaser';
import { css, PALETTE, type PaletteKey } from '../art/palette';
import { MINIMAP_COLOR } from '../art/tiles';
import { t } from '../systems/I18n';
import { Button } from './Button';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

const DEPTH = 75;
const TEX_KEY = 'worldmap';
/** Сторона картинки карты в точках. */
const MAP_PX = 192;
const ZOOMS = [0.5, 1, 2, 4] as const;

export type MarkerKind = 'player' | 'target' | 'village' | 'arena' | 'arenaDone' | 'monolith';

export interface MapMarker {
  x: number;
  y: number;
  kind: MarkerKind;
}

/** Что показывает карта: поверхность или подземелье. Координаты в тайлах. */
export interface MapWorld {
  /** Тайлов на точку при обычном масштабе. */
  step: number;
  /** id тайла для цвета; −1 — туман. */
  sample(tx: number, ty: number): number;
  /** Догрузить недостающие сводки; true — что-то добавилось (нужна перерисовка). */
  ensure(budgetMs: number): boolean;
  center: { x: number; y: number };
  markers: MapMarker[];
}

export interface MapHooks {
  close(): void;
}

function rgb(key: PaletteKey): [number, number, number] {
  const c = PALETTE[key];
  return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
}

/** Полноэкранная карта с туманом войны: перетаскивание, масштаб, метки. */
export class MapPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle;
  private frame: Phaser.GameObjects.Graphics;
  private marks: Phaser.GameObjects.Graphics;
  private image: Phaser.GameObjects.Image;
  private tex: Phaser.Textures.CanvasTexture;
  private title: Phaser.GameObjects.Text;
  private close: Button;
  private zoomIn: Button;
  private zoomOut: Button;
  private colors: [number, number, number][] = [];
  private fog = rgb('fog');
  private world: MapWorld | null = null;
  private zoom = 1;
  /** Центр обзора в тайлах. */
  private view = { x: 0, y: 0 };
  private drag: { x: number; y: number; vx: number; vy: number } | null = null;
  private pressed: Button | null = null;
  private rect = { x: 0, y: 0, k: 1 };
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private blink = 0;

  constructor(
    scene: Phaser.Scene,
    private hooks: MapHooks,
  ) {
    for (let i = 0; i < 256; i++) {
      const key = MINIMAP_COLOR[i];
      this.colors.push(key ? rgb(key) : this.fog);
    }
    if (scene.textures.exists(TEX_KEY)) scene.textures.remove(TEX_KEY);
    const tex = scene.textures.createCanvas(TEX_KEY, MAP_PX, MAP_PX);
    if (!tex) throw new Error('Не удалось создать текстуру карты');
    this.tex = tex;
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.92).setOrigin(0).setDepth(DEPTH);
    this.frame = scene.add.graphics().setDepth(DEPTH + 1);
    this.image = scene.add
      .image(0, 0, TEX_KEY)
      .setOrigin(0)
      .setDepth(DEPTH + 2);
    this.marks = scene.add.graphics().setDepth(DEPTH + 3);
    this.title = scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH + 4);
    this.close = new Button(scene, '✕', false, DEPTH + 4);
    this.zoomIn = new Button(scene, '+', false, DEPTH + 4);
    this.zoomOut = new Button(scene, '−', false, DEPTH + 4);
    this.setVisible(false);
  }

  open(world: MapWorld): void {
    this.world = world;
    this.view = { ...world.center };
    this.visible = true;
    this.setVisible(true);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (!v) {
      this.world = null;
      this.drag = null;
    }
    for (const o of [this.shade, this.frame, this.marks, this.image, this.title]) o.setVisible(v);
    for (const b of [this.close, this.zoomIn, this.zoomOut]) b.setVisible(v);
    if (v) this.layout(this.size.w, this.size.h, this.size.u, this.safe);
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    if (!this.visible) return;
    this.shade.setSize(w, h);
    const bar = 56 * u;
    const availW = w - safe.left - safe.right - 16 * u;
    const availH = h - safe.top - safe.bottom - bar - 16 * u;
    const k = Math.max(1, Math.floor(Math.min(availW, availH) / MAP_PX));
    const side = MAP_PX * k;
    const x = Math.round(safe.left + (w - safe.left - safe.right - side) / 2);
    const y = Math.round(safe.top + bar + Math.max(0, (availH - side) / 2));
    this.rect = { x, y, k };
    this.image.setPosition(x, y).setScale(k);
    const b = Math.max(2, Math.round(2 * u));
    this.frame.clear();
    this.frame.fillStyle(PALETTE.uiBorder, 1).fillRect(x - b, y - b, side + 2 * b, side + 2 * b);
    const fs = Math.round(20 * u);
    this.title
      .setText(t('menu.map'))
      .setFontSize(fs)
      .setStroke(css('outline'), Math.max(2, Math.round(fs * 0.2)))
      .setPosition(Math.round(x), Math.round(safe.top + bar / 2));
    const bs = 48 * u;
    const right = x + side;
    this.close.layoutRect(right - bs, safe.top + 4 * u, bs, bs, u);
    this.zoomIn.layoutRect(right - bs * 2 - 8 * u, safe.top + 4 * u, bs, bs, u);
    this.zoomOut.layoutRect(right - bs * 3 - 16 * u, safe.top + 4 * u, bs, bs, u);
    this.redraw();
  }

  private get perPx(): number {
    return (this.world?.step ?? 1) * (ZOOMS[this.zoom] ?? 1);
  }

  private redraw(): void {
    const w = this.world;
    if (!w) return;
    const ctx = this.tex.getContext();
    const img = ctx.createImageData(MAP_PX, MAP_PX);
    const d = img.data;
    const per = this.perPx;
    const x0 = this.view.x - (MAP_PX / 2) * per;
    const y0 = this.view.y - (MAP_PX / 2) * per;
    for (let py = 0; py < MAP_PX; py++)
      for (let px = 0; px < MAP_PX; px++) {
        const id = w.sample(Math.floor(x0 + px * per), Math.floor(y0 + py * per));
        const c = id < 0 ? this.fog : (this.colors[id] ?? this.fog);
        const k = (py * MAP_PX + px) * 4;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
        d[k + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    this.tex.refresh();
    this.drawMarkers();
  }

  private drawMarkers(): void {
    const g = this.marks;
    g.clear();
    const w = this.world;
    if (!w) return;
    const { x, y, k } = this.rect;
    const side = MAP_PX * k;
    const per = this.perPx;
    const u = this.size.u;
    const toScreen = (tx: number, ty: number) => ({
      sx: x + side / 2 + ((tx - this.view.x) / per) * k,
      sy: y + side / 2 + ((ty - this.view.y) / per) * k,
    });
    const r = Math.max(3, Math.round(4 * u));
    for (const m of w.markers) {
      let { sx, sy } = toScreen(m.x, m.y);
      const inside = sx >= x && sx <= x + side && sy >= y && sy <= y + side;
      // Цель и герой за краем прижимаются к рамке; остальные метки скрываются
      if (!inside) {
        if (m.kind !== 'target' && m.kind !== 'player') continue;
        sx = Math.min(x + side - r, Math.max(x + r, sx));
        sy = Math.min(y + side - r, Math.max(y + r, sy));
      }
      g.lineStyle(Math.max(1, Math.round(u)), PALETTE.outline, 1);
      switch (m.kind) {
        case 'player':
          if (Math.floor(this.blink * 3) % 2 === 0) g.fillStyle(PALETTE.mapPlayer, 1);
          else g.fillStyle(PALETTE.white, 1);
          g.fillCircle(sx, sy, r).strokeCircle(sx, sy, r);
          break;
        case 'target':
          g.fillStyle(PALETTE.zoneEdge, 1);
          g.fillTriangle(sx, sy - r * 1.5, sx + r * 1.2, sy, sx, sy + r * 1.5);
          g.fillTriangle(sx, sy - r * 1.5, sx - r * 1.2, sy, sx, sy + r * 1.5);
          break;
        case 'village':
          g.fillStyle(PALETTE.roof, 1).fillRect(sx - r, sy - r, r * 2, r * 2);
          g.strokeRect(sx - r, sy - r, r * 2, r * 2);
          break;
        case 'arena':
        case 'arenaDone':
          g.lineStyle(
            Math.max(2, Math.round(2 * u)),
            m.kind === 'arena' ? PALETTE.uiDanger : PALETTE.uiTextDim,
            1,
          );
          g.lineBetween(sx - r, sy - r, sx + r, sy + r).lineBetween(sx - r, sy + r, sx + r, sy - r);
          break;
        case 'monolith':
          g.fillStyle(PALETTE.nullGlow, 1).fillRect(sx - r / 2, sy - r * 1.5, r, r * 3);
          g.strokeRect(sx - r / 2, sy - r * 1.5, r, r * 3);
          break;
      }
    }
  }

  update(dt: number): void {
    if (!this.visible || !this.world) return;
    this.blink += dt;
    if (this.world.ensure(4)) this.redraw();
    else this.drawMarkers();
  }

  private zoomBy(dir: -1 | 1): void {
    this.zoom = Math.min(ZOOMS.length - 1, Math.max(0, this.zoom + dir));
    this.redraw();
  }

  private hit(x: number, y: number): Button | null {
    for (const b of [this.close, this.zoomIn, this.zoomOut]) if (b.contains(x, y)) return b;
    return null;
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    this.pressed?.setPressed(true);
    if (!this.pressed) this.drag = { x, y, vx: this.view.x, vy: this.view.y };
  }

  move(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    const per = this.perPx / this.rect.k;
    this.view = { x: d.vx - (x - d.x) * per, y: d.vy - (y - d.y) * per };
    this.redraw();
  }

  up(x: number, y: number): void {
    this.drag = null;
    const was = this.pressed;
    this.pressed = null;
    was?.setPressed(false);
    if (!was || this.hit(x, y) !== was) return;
    // Зум «+» уменьшает число тайлов на точку (ближе); ZOOMS идёт от ближнего к дальнему
    if (was === this.close) this.hooks.close();
    else if (was === this.zoomIn) this.zoomBy(-1);
    else this.zoomBy(1);
  }

  key(e: KeyboardEvent): void {
    const per = this.perPx * 16;
    switch (e.code) {
      case 'Equal':
      case 'NumpadAdd':
        this.zoomBy(-1);
        return;
      case 'Minus':
      case 'NumpadSubtract':
        this.zoomBy(1);
        return;
      case 'ArrowLeft':
        this.view.x -= per;
        break;
      case 'ArrowRight':
        this.view.x += per;
        break;
      case 'ArrowUp':
        this.view.y -= per;
        break;
      case 'ArrowDown':
        this.view.y += per;
        break;
      default:
        return;
    }
    this.redraw();
  }
}
