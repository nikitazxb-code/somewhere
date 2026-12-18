import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import type { HeroState } from '../systems/HeroState';
import { UI_FONT } from './font';
import { contains, type Rect } from './inventoryLayout';
import { MIN_TOUCH_CSS } from './TouchControls';

export type TopBarAction = 'inventory' | 'journal' | 'pause' | 'quick' | 'perk';

interface BarButton {
  action: TopBarAction;
  rect: Rect;
  icon: Phaser.GameObjects.Image;
  /** Подпись клавиши в углу (только для клавиатуры и мыши). */
  key: Phaser.GameObjects.Text;
  visible: boolean;
}

/** Стартовая иконка быстрого слота, когда лечиться нечем. */
const QUICK_PLACEHOLDER = 'potion_small';

/**
 * Ряд кнопок под HUD: сумка, быстрый слот лечения и звезда нового уровня.
 * Работает для мыши и пальца; размер кнопки не меньше 48 CSS-пикселей.
 */
export class TopBar {
  private gfx: Phaser.GameObjects.Graphics;
  private buttons: BarButton[];
  private count: Phaser.GameObjects.Text;
  private pressed: TopBarAction | null = null;
  private pulse = 0;
  private u = 1;
  private visible = true;
  private keys: Partial<Record<TopBarAction, string>> = {};
  private x = 0;
  private y = 0;

  constructor(
    scene: Phaser.Scene,
    private hero: HeroState,
  ) {
    this.gfx = scene.add.graphics().setDepth(15);
    const make = (action: TopBarAction, tex: string, frame: string): BarButton => ({
      action,
      rect: { x: 0, y: 0, w: 0, h: 0 },
      icon: scene.add.image(0, 0, tex, frame).setDepth(16),
      key: scene.add
        .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiAccent'), stroke: css('outline') })
        .setOrigin(0, 0)
        .setDepth(17),
      visible: true,
    });
    this.buttons = [
      make('inventory', TEX.icons, 'bag'),
      make('journal', TEX.icons, 'scroll'),
      make('pause', TEX.icons, 'pause'),
      make('quick', TEX.items, QUICK_PLACEHOLDER),
      make('perk', TEX.icons, 'star'),
    ];
    this.count = scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') })
      .setOrigin(1, 1)
      .setDepth(17);
    hero.changed.on(() => this.refresh());
  }

  /** Левый верхний угол ряда (под HUD), в реальных пикселях. */
  layout(x: number, y: number, u: number): void {
    this.u = u;
    this.x = x;
    this.y = y;
    const fs = Math.round(12 * u);
    this.count.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.25)));
    const ks = Math.round(10 * u);
    for (const b of this.buttons)
      b.key.setFontSize(ks).setStroke(css('outline'), Math.max(2, Math.round(ks * 0.3)));
    this.refresh();
  }

  /** Подписи клавиш в углах кнопок; пустой объект — скрыть (сенсорный ввод). */
  setKeyHints(keys: Partial<Record<TopBarAction, string>>): void {
    this.keys = keys;
    this.refresh();
  }

  /** Нижняя граница ряда. */
  get bottom(): number {
    return this.y + MIN_TOUCH_CSS * this.u;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.refresh();
  }

  private refresh(): void {
    const u = this.u;
    const size = Math.round(MIN_TOUCH_CSS * u);
    const gap = Math.round(8 * u);
    const perk = this.buttons.find((b) => b.action === 'perk');
    if (perk) perk.visible = this.hero.pendingPerks > 0;
    let x = this.x;
    for (const b of this.buttons) {
      b.rect = { x, y: this.y, w: size, h: size };
      if (b.visible) x += size + gap;
      const show = this.visible && b.visible;
      const tex = b.icon.texture.key;
      const scale =
        tex === TEX.items
          ? Math.max(1, Math.floor((size * 0.7) / 12))
          : Math.max(1, Math.round((size * 0.6) / 16));
      b.icon
        .setScale(scale)
        .setPosition(Math.round(b.rect.x + size / 2), Math.round(this.y + size / 2))
        .setVisible(show);
      const k = this.keys[b.action] ?? '';
      b.key
        .setText(k)
        .setPosition(Math.round(b.rect.x + 3 * u), Math.round(this.y + 1 * u))
        .setVisible(show && k !== '');
    }
    // Быстрый слот: что будет выпито или съедено и сколько осталось
    const quick = this.buttons.find((b) => b.action === 'quick');
    if (quick) {
      const id = this.hero.quickHealItem();
      quick.icon.setFrame(id ?? QUICK_PLACEHOLDER).setAlpha(id ? 1 : 0.35);
      this.count
        .setText(id ? String(this.hero.count(id)) : '')
        .setPosition(quick.rect.x + quick.rect.w - 3 * u, quick.rect.y + quick.rect.h - 2 * u)
        .setVisible(this.visible);
    }
    this.draw();
  }

  private draw(): void {
    const g = this.gfx;
    g.clear();
    if (!this.visible) return;
    const u = this.u;
    for (const b of this.buttons) {
      if (!b.visible) continue;
      const r = b.rect;
      const held = this.pressed === b.action;
      const star = b.action === 'perk';
      g.fillStyle(held ? PALETTE.uiPanelLight : PALETTE.uiPanel, held ? 0.9 : 0.7).fillRect(
        r.x,
        r.y,
        r.w,
        r.h,
      );
      const glow = star ? 0.55 + 0.45 * Math.abs(Math.sin(this.pulse * 3)) : 0.9;
      g.lineStyle(Math.max(2, Math.round(2 * u)), star || held ? PALETTE.uiAccent : PALETTE.uiBorder, glow);
      g.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  /** Мигание звезды, пока есть невыбранный перк. */
  update(dt: number): void {
    if (this.hero.pendingPerks <= 0 || !this.visible) return;
    this.pulse += dt;
    this.draw();
  }

  private hit(x: number, y: number): TopBarAction | null {
    if (!this.visible) return null;
    for (const b of this.buttons) if (b.visible && contains(b.rect, x, y)) return b.action;
    return null;
  }

  /** true, если касание попало в ряд кнопок. */
  down(x: number, y: number): boolean {
    this.pressed = this.hit(x, y);
    this.draw();
    return this.pressed !== null;
  }

  /** Действие, если палец отпущен на той же кнопке. */
  up(x: number, y: number): TopBarAction | null {
    const was = this.pressed;
    if (was === null) return null;
    this.pressed = null;
    this.draw();
    return this.hit(x, y) === was ? was : null;
  }

  /** Указатель сейчас держит кнопку ряда. */
  get holding(): boolean {
    return this.pressed !== null;
  }
}
