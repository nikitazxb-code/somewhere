import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { UI_FONT } from './font';

/** Минимальная высота кнопки в CSS-пикселях (требование площадок: 44). */
export const MIN_BUTTON_CSS = 48;

/** Кнопка интерфейса в реальных пикселях: прямоугольник и подпись. */
export class Button {
  private gfx: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private rect = new Phaser.Geom.Rectangle();
  private pressed = false;
  enabled = true;
  private u = 1;
  /** Размер подписи в CSS-пикселях. */
  fontCss = 16;

  constructor(
    scene: Phaser.Scene,
    text: string,
    private primary = false,
    depth = 41,
  ) {
    this.gfx = scene.add.graphics().setDepth(depth);
    this.label = scene.add
      .text(0, 0, text, { fontFamily: UI_FONT, color: css('uiText'), align: 'center' })
      .setOrigin(0.5)
      .setDepth(depth + 1);
  }

  /** Центр и размер в реальных пикселях; u — CSS-пиксель. */
  layout(cx: number, cy: number, w: number, u: number): void {
    const h = MIN_BUTTON_CSS * u;
    this.rect.setTo(Math.round(cx - w / 2), Math.round(cy - h / 2), Math.round(w), Math.round(h));
    this.label.setFontSize(Math.round(this.fontCss * u)).setPosition(Math.round(cx), Math.round(cy));
    this.label.setWordWrapWidth(w - 8 * u, true);
    this.draw(u);
  }

  /** Прямоугольник по краям (x, y, ширина, высота), высота не меньше 48 CSS. */
  layoutRect(x: number, y: number, w: number, h: number, u: number): void {
    this.layout(x + w / 2, y + h / 2, w, u);
    if (h > MIN_BUTTON_CSS * u) {
      this.rect.setTo(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
      this.draw(u);
    }
  }

  setText(text: string): void {
    this.label.setText(text);
  }

  private draw(u = this.u): void {
    this.u = u;
    const g = this.gfx;
    const r = this.rect;
    g.clear();
    const fill = this.pressed ? PALETTE.uiPanelLight : this.primary ? PALETTE.uiPanelLight : PALETTE.uiPanel;
    g.fillStyle(fill, this.enabled ? 0.95 : 0.5).fillRect(r.x, r.y, r.width, r.height);
    g.lineStyle(
      Math.max(2, Math.round(2 * u)),
      this.primary ? PALETTE.uiAccent : PALETTE.uiBorder,
      this.enabled ? 1 : 0.4,
    );
    g.strokeRect(r.x, r.y, r.width, r.height);
    this.label.setAlpha(this.enabled ? 1 : 0.5);
  }

  contains(x: number, y: number): boolean {
    return this.enabled && this.rect.contains(x, y);
  }

  setPressed(v: boolean): void {
    if (this.pressed === v) return;
    this.pressed = v;
    this.draw();
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    this.draw();
  }

  setVisible(v: boolean): void {
    this.gfx.setVisible(v);
    this.label.setVisible(v);
  }

  destroy(): void {
    this.gfx.destroy();
    this.label.destroy();
  }
}
