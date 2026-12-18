import Phaser from 'phaser';
import { css, PALETTE, type PaletteKey } from '../art/palette';
import { MINIMAP_COLOR } from '../art/tiles';
import { t } from '../systems/I18n';
import { nextPinKind, togglePin, type MapPin, type PinKind } from '../systems/mapPins';
import { Button } from './Button';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

const DEPTH = 75;
const TEX_KEY = 'worldmap';
/** Сторона картинки карты в точках. */
const MAP_PX = 192;
/** Масштаб: множитель тайлов на точку (меньше — ближе). */
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 8;
/** Сдвиг, после которого касание считается перетаскиванием, CSS-пиксели. */
const TAP_CSS = 8;

export type MarkerKind =
  | 'player'
  | 'target'
  | 'village'
  | 'arena'
  | 'arenaDone'
  | 'monolith'
  /** Открытое место: лагерь, руины, хутор, шахта… */
  | 'poi'
  | 'dungeon';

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
  /** Метки игрока (изменяются на месте); нет — метки ставить нельзя (подземелье). */
  pins?: MapPin[];
  pinsChanged?(): void;
}

export interface MapHooks {
  close(): void;
}

function rgb(key: PaletteKey): [number, number, number] {
  const c = PALETTE[key];
  return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
}

export const PIN_COLOR: Record<PinKind, PaletteKey> = {
  flag: 'uiDanger',
  star: 'gold',
  dot: 'monitor',
  cross: 'white',
};

/** Значок метки игрока; r — половина размера. */
export function drawPin(
  g: Phaser.GameObjects.Graphics,
  kind: PinKind,
  x: number,
  y: number,
  r: number,
  line: number,
): void {
  const c = PALETTE[PIN_COLOR[kind]];
  g.lineStyle(line, PALETTE.outline, 1);
  switch (kind) {
    case 'flag':
      g.fillStyle(PALETTE.outline, 1).fillRect(x - r * 0.6 - line / 2, y - r * 1.3, line * 1.5, r * 2.3);
      g.fillStyle(c, 1).fillTriangle(
        x - r * 0.4,
        y - r * 1.3,
        x + r * 1.1,
        y - r * 0.8,
        x - r * 0.4,
        y - r * 0.2,
      );
      g.strokeTriangle(x - r * 0.4, y - r * 1.3, x + r * 1.1, y - r * 0.8, x - r * 0.4, y - r * 0.2);
      break;
    case 'star': {
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.5 : r * 1.2;
        pts.push(new Phaser.Math.Vector2(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
      }
      g.fillStyle(c, 1).fillPoints(pts, true);
      g.strokePoints(pts, true, true);
      break;
    }
    case 'dot':
      g.fillStyle(c, 1).fillCircle(x, y, r);
      g.strokeCircle(x, y, r);
      break;
    case 'cross':
      g.lineStyle(line * 3, PALETTE.outline, 1);
      g.lineBetween(x - r, y - r, x + r, y + r).lineBetween(x - r, y + r, x + r, y - r);
      g.lineStyle(line * 1.6, c, 1);
      g.lineBetween(x - r, y - r, x + r, y + r).lineBetween(x - r, y + r, x + r, y - r);
      break;
  }
}

/** Полноэкранная карта с туманом войны: перетаскивание, плавный масштаб (кнопки, колесо, щипок), метки игрока. */
export class MapPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle;
  private frame: Phaser.GameObjects.Graphics;
  private marks: Phaser.GameObjects.Graphics;
  private icons: Phaser.GameObjects.Graphics;
  private image: Phaser.GameObjects.Image;
  private tex: Phaser.Textures.CanvasTexture;
  private title: Phaser.GameObjects.Text;
  private help: Phaser.GameObjects.Text;
  private close: Button;
  private zoomIn: Button;
  private zoomOut: Button;
  private pinBtn: Button;
  private colors: [number, number, number][] = [];
  private fog = rgb('fog');
  private world: MapWorld | null = null;
  private zoom = 1;
  /** Центр обзора в тайлах. */
  private view = { x: 0, y: 0 };
  /** Активные указатели: id → позиция. */
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
  private pinch: { dist: number; zoom: number } | null = null;
  private pressed: Button | null = null;
  private pinKind: PinKind = 'flag';
  private rect = { x: 0, y: 0, k: 1 };
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private blink = 0;
  private dirty = false;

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
    const text = (size: number) =>
      scene.add
        .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') })
        .setData('size', size)
        .setDepth(DEPTH + 4);
    this.title = text(20).setOrigin(0, 0.5);
    this.help = text(13).setOrigin(0.5, 0).setColor(css('uiTextDim'));
    this.close = new Button(scene, '✕', false, DEPTH + 4);
    this.zoomIn = new Button(scene, '+', false, DEPTH + 4);
    this.zoomOut = new Button(scene, '−', false, DEPTH + 4);
    this.pinBtn = new Button(scene, '', false, DEPTH + 4);
    this.icons = scene.add.graphics().setDepth(DEPTH + 6);
    this.setVisible(false);
  }

  open(world: MapWorld): void {
    this.world = world;
    this.view = { ...world.center };
    this.visible = true;
    this.setVisible(true);
  }

  private get buttons(): Button[] {
    return this.world?.pins
      ? [this.close, this.zoomIn, this.zoomOut, this.pinBtn]
      : [this.close, this.zoomIn, this.zoomOut];
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (!v) {
      this.world = null;
      this.drag = null;
      this.pinch = null;
      this.pointers.clear();
    }
    for (const o of [this.shade, this.frame, this.marks, this.image, this.title, this.help, this.icons])
      o.setVisible(v);
    for (const b of [this.close, this.zoomIn, this.zoomOut, this.pinBtn]) b.setVisible(v);
    if (v) {
      this.pinBtn.setVisible(!!this.world?.pins);
      this.layout(this.size.w, this.size.h, this.size.u, this.safe);
    }
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    if (!this.visible) return;
    this.shade.setSize(w, h);
    const bar = 56 * u;
    const foot = 26 * u;
    const availW = w - safe.left - safe.right - 16 * u;
    const availH = h - safe.top - safe.bottom - bar - foot - 8 * u;
    const k = Math.max(1, Math.floor(Math.min(availW, availH) / MAP_PX));
    const side = MAP_PX * k;
    const x = Math.round(safe.left + (w - safe.left - safe.right - side) / 2);
    const y = Math.round(safe.top + bar + Math.max(0, (availH - side) / 2));
    this.rect = { x, y, k };
    this.image.setPosition(x, y).setScale(k);
    const b = Math.max(2, Math.round(2 * u));
    this.frame.clear();
    this.frame.fillStyle(PALETTE.uiBorder, 1).fillRect(x - b, y - b, side + 2 * b, side + 2 * b);
    for (const txt of [this.title, this.help]) {
      const fs = Math.round((txt.getData('size') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.2)));
    }
    this.title.setText(t('menu.map')).setPosition(Math.round(x), Math.round(safe.top + bar / 2));
    this.help
      .setText(t(this.world?.pins ? 'map.help' : 'map.helpDungeon'))
      .setWordWrapWidth(Math.max(side, 200 * u), true)
      .setPosition(Math.round(x + side / 2), Math.round(y + side + 6 * u));
    const bs = 48 * u;
    const gap = 8 * u;
    const right = Math.min(x + side, w - safe.right - 8 * u);
    this.close.layoutRect(right - bs, safe.top + 4 * u, bs, bs, u);
    this.zoomIn.layoutRect(right - bs * 2 - gap, safe.top + 4 * u, bs, bs, u);
    this.zoomOut.layoutRect(right - bs * 3 - gap * 2, safe.top + 4 * u, bs, bs, u);
    this.pinBtn.layoutRect(right - bs * 4 - gap * 3, safe.top + 4 * u, bs, bs, u);
    this.pinIconAt = { x: right - bs * 3.5 - gap * 3, y: safe.top + 4 * u + bs / 2 };
    this.redraw();
  }

  private pinIconAt = { x: 0, y: 0 };

  private get perPx(): number {
    return (this.world?.step ?? 1) * this.zoom;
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
    this.dirty = false;
    this.drawMarkers();
  }

  /** Тайл под точкой экрана. */
  private toTile(sx: number, sy: number): { x: number; y: number } {
    const { x, y, k } = this.rect;
    const side = MAP_PX * k;
    const per = this.perPx;
    return {
      x: this.view.x + ((sx - x - side / 2) / k) * per,
      y: this.view.y + ((sy - y - side / 2) / k) * per,
    };
  }

  private toScreen(tx: number, ty: number): { sx: number; sy: number } {
    const { x, y, k } = this.rect;
    const side = MAP_PX * k;
    const per = this.perPx;
    return {
      sx: x + side / 2 + ((tx - this.view.x) / per) * k,
      sy: y + side / 2 + ((ty - this.view.y) / per) * k,
    };
  }

  private insideMap(sx: number, sy: number): boolean {
    const { x, y, k } = this.rect;
    const side = MAP_PX * k;
    return sx >= x && sx <= x + side && sy >= y && sy <= y + side;
  }

  private drawMarkers(): void {
    const g = this.marks;
    g.clear();
    const w = this.world;
    if (!w) return;
    const { x, y, k } = this.rect;
    const side = MAP_PX * k;
    const u = this.size.u;
    const r = Math.max(3, Math.round(4 * u));
    const line = Math.max(1, Math.round(u));
    for (const p of w.pins ?? []) {
      const { sx, sy } = this.toScreen(p.x, p.y);
      if (this.insideMap(sx, sy)) drawPin(g, p.kind, sx, sy, Math.max(r * 1.4, 7 * u), line);
    }
    for (const m of w.markers) {
      let { sx, sy } = this.toScreen(m.x, m.y);
      // Цель и герой за краем прижимаются к рамке; остальные метки скрываются
      if (!this.insideMap(sx, sy)) {
        if (m.kind !== 'target' && m.kind !== 'player') continue;
        sx = Math.min(x + side - r, Math.max(x + r, sx));
        sy = Math.min(y + side - r, Math.max(y + r, sy));
      }
      g.lineStyle(line, PALETTE.outline, 1);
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
        case 'poi':
          g.fillStyle(PALETTE.mapSite, 1);
          g.fillCircle(sx, sy, r * 0.6).strokeCircle(sx, sy, r * 0.6);
          break;
        case 'dungeon':
          g.fillStyle(PALETTE.stoneDark, 1);
          g.fillTriangle(sx, sy - r, sx + r, sy + r * 0.8, sx - r, sy + r * 0.8);
          g.strokeTriangle(sx, sy - r, sx + r, sy + r * 0.8, sx - r, sy + r * 0.8);
          break;
        case 'monolith':
          g.fillStyle(PALETTE.nullGlow, 1).fillRect(sx - r / 2, sy - r * 1.5, r, r * 3);
          g.strokeRect(sx - r / 2, sy - r * 1.5, r, r * 3);
          break;
      }
    }
    // Значок выбранного вида метки на кнопке
    this.icons.clear();
    if (w.pins) drawPin(this.icons, this.pinKind, this.pinIconAt.x, this.pinIconAt.y, 9 * u, line);
  }

  update(dt: number): void {
    if (!this.visible || !this.world) return;
    this.blink += dt;
    if (this.world.ensure(4) || this.dirty) this.redraw();
    else this.drawMarkers();
  }

  /** Новый масштаб; точка экрана (sx, sy) остаётся на месте. */
  private setZoom(z: number, sx?: number, sy?: number): void {
    const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    if (nz === this.zoom) return;
    if (sx !== undefined && sy !== undefined && this.insideMap(sx, sy)) {
      const before = this.toTile(sx, sy);
      this.zoom = nz;
      const after = this.toTile(sx, sy);
      this.view.x += before.x - after.x;
      this.view.y += before.y - after.y;
    } else this.zoom = nz;
    // Перерисовка раз в кадр (в update), чтобы щипок и колесо не тормозили
    this.dirty = true;
  }

  /** Колесо мыши: масштаб вокруг курсора. */
  wheel(dy: number, sx: number, sy: number): void {
    if (!this.visible) return;
    this.setZoom(this.zoom * Math.pow(2, dy / 400), sx, sy);
  }

  private hit(x: number, y: number): Button | null {
    for (const b of this.buttons) if (b.contains(x, y)) return b;
    return null;
  }

  down(x: number, y: number, id = 0): void {
    this.pointers.set(id, { x, y });
    if (this.pointers.size >= 2) {
      // Второй палец: щипок вместо перетаскивания и нажатий
      const [a, b] = [...this.pointers.values()];
      if (a && b) this.pinch = { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom: this.zoom };
      this.drag = null;
      this.pressed?.setPressed(false);
      this.pressed = null;
      return;
    }
    this.pressed = this.hit(x, y);
    this.pressed?.setPressed(true);
    if (!this.pressed) this.drag = { x, y, vx: this.view.x, vy: this.view.y, moved: false };
  }

  move(x: number, y: number, id = 0): void {
    if (!this.pointers.has(id)) return;
    this.pointers.set(id, { x, y });
    const pinch = this.pinch;
    if (pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      if (!a || !b) return;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      this.setZoom(pinch.zoom * (pinch.dist / dist), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < TAP_CSS * this.size.u) return;
    d.moved = true;
    const per = this.perPx / this.rect.k;
    this.view = { x: d.vx - (x - d.x) * per, y: d.vy - (y - d.y) * per };
    this.dirty = true;
  }

  up(x: number, y: number, id = 0): void {
    this.pointers.delete(id);
    if (this.pinch) {
      // Щипок закончился, когда отпущены все пальцы
      if (this.pointers.size === 0) this.pinch = null;
      return;
    }
    const drag = this.drag;
    this.drag = null;
    const was = this.pressed;
    this.pressed = null;
    was?.setPressed(false);
    if (drag && !drag.moved && this.insideMap(x, y)) {
      this.tapMap(x, y);
      return;
    }
    if (!was || this.hit(x, y) !== was) return;
    if (was === this.close) this.hooks.close();
    else if (was === this.zoomIn) this.setZoom(this.zoom / 2);
    else if (was === this.zoomOut) this.setZoom(this.zoom * 2);
    else if (was === this.pinBtn) {
      this.pinKind = nextPinKind(this.pinKind);
      this.drawMarkers();
    }
  }

  /** Касание карты: поставить метку или снять ту, что под пальцем. */
  private tapMap(sx: number, sy: number): void {
    const w = this.world;
    if (!w?.pins) return;
    const tile = this.toTile(sx, sy);
    // Радиус попадания — около 14 CSS-пикселей экрана
    const radius = ((14 * this.size.u) / this.rect.k) * this.perPx;
    if (togglePin(w.pins, tile.x, tile.y, this.pinKind, radius) !== 'full') w.pinsChanged?.();
    this.drawMarkers();
  }

  key(e: KeyboardEvent): void {
    const per = this.perPx * 16;
    switch (e.code) {
      case 'Equal':
      case 'NumpadAdd':
        this.setZoom(this.zoom / 2);
        return;
      case 'Minus':
      case 'NumpadSubtract':
        this.setZoom(this.zoom * 2);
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
    this.dirty = true;
  }
}
