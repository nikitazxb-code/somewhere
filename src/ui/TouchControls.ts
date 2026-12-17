import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import type { IconName } from '../art/icons';
import type { InputAction, InputHub } from '../input/InputHub';
import { stickVector } from '../input/moveVector';
import type { Insets } from './safeArea';

interface TouchButton {
  action: InputAction;
  icon: Phaser.GameObjects.Image;
  /** Иконка из текстуры предметов (масштаб под размер 12). */
  item: boolean;
  x: number;
  y: number;
  r: number;
  pointerId: number | null;
}

interface StickState {
  pointerId: number | null;
  cx: number;
  cy: number;
  kx: number;
  ky: number;
  r: number;
  homeX: number;
  homeY: number;
}

/** Минимальный размер области нажатия в CSS-пикселях. */
export const MIN_TOUCH_CSS = 44;

/**
 * Виртуальный стик (появляется там, где коснулись в левой половине)
 * и крупные кнопки справа. Все размеры в реальных пикселях: u = CSS-пиксель.
 */
export class TouchControls {
  private gfx: Phaser.GameObjects.Graphics;
  private buttons: TouchButton[];
  private stick: StickState = { pointerId: null, cx: 0, cy: 0, kx: 0, ky: 0, r: 50, homeX: 0, homeY: 0 };
  private visible = true;
  private width = 0;

  constructor(
    scene: Phaser.Scene,
    private hub: InputHub,
  ) {
    this.gfx = scene.add.graphics().setDepth(10);
    const make = (action: InputAction, icon: IconName): TouchButton => ({
      action,
      icon: scene.add.image(0, 0, TEX.icons, icon).setDepth(11),
      item: false,
      x: 0,
      y: 0,
      r: 30,
      pointerId: null,
    });
    const quick: TouchButton = {
      ...make('quick', 'action'),
      icon: scene.add.image(0, 0, TEX.items, 'potion_small').setDepth(11),
      item: true,
    };
    this.buttons = [make('attack', 'attack'), make('action', 'action'), make('dodge', 'dodge'), quick];
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.width = w;
    const pad = 20 * u;
    const big = Math.max(40 * u, (MIN_TOUCH_CSS / 2) * u);
    const small = Math.max(30 * u, (MIN_TOUCH_CSS / 2) * u);
    const [attack, action, dodge, quick] = this.buttons;
    if (!attack || !action || !dodge || !quick) return;
    attack.r = big;
    attack.x = w - safe.right - pad - big;
    attack.y = h - safe.bottom - pad - big;
    dodge.r = small;
    dodge.x = attack.x - big - 16 * u - small;
    dodge.y = attack.y + big - small;
    action.r = small;
    action.x = attack.x + big - small;
    action.y = attack.y - big - 16 * u - small;
    // Лечение по диагонали между уворотом и действием
    quick.r = small;
    quick.x = dodge.x;
    quick.y = action.y;
    for (const b of this.buttons) {
      // Иконка с целым масштабом, чтобы пиксели оставались чёткими
      const s = Math.max(1, Math.round((b.r * 1.1) / (b.item ? 12 : 16)));
      b.icon.setPosition(Math.round(b.x), Math.round(b.y)).setScale(s);
    }
    this.stick.r = 52 * u;
    this.stick.homeX = safe.left + pad + this.stick.r + 8 * u;
    this.stick.homeY = h - safe.bottom - pad - this.stick.r - 8 * u;
    if (this.stick.pointerId === null) this.resetStick();
    this.draw();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    if (!v) this.releaseAll();
    for (const b of this.buttons) b.icon.setVisible(v);
    this.draw();
  }

  /** true, если касание обработано контролами. */
  handleDown(p: Phaser.Input.Pointer): boolean {
    if (!this.visible) return false;
    for (const b of this.buttons) {
      // Зона нажатия чуть больше кнопки
      if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r * 1.15) {
        b.pointerId = p.id;
        this.hub.press(b.action);
        this.draw();
        return true;
      }
    }
    if (p.x < this.width * 0.5 && this.stick.pointerId === null) {
      this.stick.pointerId = p.id;
      this.stick.cx = p.x;
      this.stick.cy = p.y;
      this.stick.kx = p.x;
      this.stick.ky = p.y;
      this.draw();
      return true;
    }
    return false;
  }

  handleMove(p: Phaser.Input.Pointer): void {
    if (p.id !== this.stick.pointerId) return;
    const s = this.stick;
    let dx = p.x - s.cx;
    let dy = p.y - s.cy;
    const len = Math.hypot(dx, dy);
    if (len > s.r) {
      // Стик «тянется» за пальцем, если тот ушёл далеко
      const k = (len - s.r) / len;
      s.cx += dx * k;
      s.cy += dy * k;
      dx = p.x - s.cx;
      dy = p.y - s.cy;
    }
    s.kx = p.x;
    s.ky = p.y;
    this.hub.stick = stickVector(dx, dy, s.r);
    this.draw();
  }

  handleUp(p: Phaser.Input.Pointer): void {
    if (p.id === this.stick.pointerId) {
      this.resetStick();
      this.hub.stick = { x: 0, y: 0 };
    }
    for (const b of this.buttons) if (b.pointerId === p.id) b.pointerId = null;
    this.draw();
  }

  /** Удержание атаки: повторные нажатия, частоту ограничивает кулдаун героя. */
  update(): void {
    for (const b of this.buttons) if (b.pointerId !== null && b.action === 'attack') this.hub.press('attack');
  }

  releaseAll(): void {
    for (const b of this.buttons) b.pointerId = null;
    this.resetStick();
    this.hub.stick = { x: 0, y: 0 };
  }

  private resetStick(): void {
    const s = this.stick;
    s.pointerId = null;
    s.cx = s.homeX;
    s.cy = s.homeY;
    s.kx = s.homeX;
    s.ky = s.homeY;
  }

  private draw(): void {
    const g = this.gfx;
    g.clear();
    if (!this.visible) return;
    const s = this.stick;
    const active = s.pointerId !== null;
    g.fillStyle(PALETTE.uiPanel, active ? 0.45 : 0.25);
    g.fillCircle(s.cx, s.cy, s.r);
    g.lineStyle(Math.max(2, s.r * 0.04), PALETTE.uiStick, active ? 0.5 : 0.25);
    g.strokeCircle(s.cx, s.cy, s.r);
    g.fillStyle(PALETTE.uiStick, active ? 0.7 : 0.35);
    g.fillCircle(s.kx, s.ky, s.r * 0.42);

    for (const b of this.buttons) {
      const held = b.pointerId !== null;
      g.fillStyle(held ? PALETTE.uiPanelLight : PALETTE.uiPanel, held ? 0.85 : 0.6);
      g.fillCircle(b.x, b.y, b.r);
      g.lineStyle(Math.max(2, b.r * 0.06), held ? PALETTE.uiAccent : PALETTE.uiBorder, 0.9);
      g.strokeCircle(b.x, b.y, b.r);
    }
  }
}
