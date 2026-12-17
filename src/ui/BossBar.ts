import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { UI_FONT } from './font';

/** Крупная полоса здоровья босса сверху по центру. */
export class BossBar {
  private gfx: Phaser.GameObjects.Graphics;
  private name: Phaser.GameObjects.Text;
  visible = false;
  private rect = { x: 0, y: 0, w: 1, h: 1 };
  private u = 1;

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(21);
    this.name = scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') })
      .setOrigin(0.5, 1)
      .setDepth(22);
    this.setVisible(false);
  }

  layout(cx: number, top: number, width: number, u: number): void {
    this.u = u;
    const h = Math.round(12 * u);
    const fs = Math.round(15 * u);
    this.name.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.22)));
    this.rect = { x: Math.round(cx - width / 2), y: Math.round(top + fs + 6 * u), w: Math.round(width), h };
    this.name.setPosition(Math.round(cx), Math.round(this.rect.y - 2 * u));
  }

  show(name: string): void {
    this.name.setText(name);
    this.setVisible(true);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.name.setVisible(v);
    if (!v) this.gfx.clear();
  }

  update(ratio: number): void {
    if (!this.visible) return;
    const g = this.gfx;
    const r = this.rect;
    const b = Math.max(2, Math.round(2 * this.u));
    g.clear();
    g.fillStyle(PALETTE.outline, 1).fillRect(r.x - b, r.y - b, r.w + 2 * b, r.h + 2 * b);
    g.fillStyle(PALETTE.hpBarBack, 1).fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle(PALETTE.hpBar, 1).fillRect(r.x, r.y, Math.round(r.w * Math.max(0, Math.min(1, ratio))), r.h);
    // Отметки фаз: две трети и треть
    g.fillStyle(PALETTE.outline, 0.8);
    for (const k of [1 / 3, 2 / 3])
      g.fillRect(Math.round(r.x + r.w * k), r.y, Math.max(1, Math.round(this.u)), r.h);
  }
}
