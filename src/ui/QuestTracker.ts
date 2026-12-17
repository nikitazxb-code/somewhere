import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { TILE } from '../art/tiles';
import type { Vec2 } from '../input/moveVector';
import { t } from '../systems/I18n';
import type { QuestTarget } from '../systems/QuestDirector';
import { UI_FONT } from './font';

/** Строка текущей цели под кнопками HUD: стрелка в сторону цели и расстояние. */
export class QuestTracker {
  private gfx: Phaser.GameObjects.Graphics;
  private text: Phaser.GameObjects.Text;
  private u = 1;
  private x = 0;
  private y = 0;
  private wrap = 200;
  private shown = true;

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(18);
    this.text = scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') })
      .setOrigin(0, 0.5)
      .setDepth(19);
  }

  layout(x: number, y: number, u: number, maxWidth: number): void {
    this.u = u;
    this.x = x;
    this.y = y;
    this.wrap = maxWidth;
    const fs = Math.round(14 * u);
    this.text.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.22)));
  }

  setVisible(v: boolean): void {
    this.shown = v;
    if (!v) {
      this.gfx.clear();
      this.text.setVisible(false);
    }
  }

  /** Обновить по цели и позиции героя (пиксели мира). */
  update(target: QuestTarget | null, hero: Vec2): void {
    const g = this.gfx;
    g.clear();
    if (!this.shown || !target) {
      this.text.setVisible(false);
      return;
    }
    const u = this.u;
    const r = 11 * u;
    const cx = this.x + r;
    const cy = this.y;
    const known = Number.isFinite(target.x);
    let label = target.label;
    if (known) {
      const dx = target.x - hero.x;
      const dy = target.y - hero.y;
      const dist = Math.round(Math.hypot(dx, dy) / TILE);
      label = dist > 3 ? `${label} · ${t('quest.dist', { n: dist })}` : `${label} · ${t('quest.here')}`;
      // Стрелка-треугольник в сторону цели
      const a = Math.atan2(dy, dx);
      const p = (ang: number, len: number) =>
        new Phaser.Math.Vector2(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      g.fillStyle(PALETTE.uiPanel, 0.75).fillCircle(cx, cy, r + 2 * u);
      g.lineStyle(Math.max(1, Math.round(1.5 * u)), PALETTE.uiBorder, 1).strokeCircle(cx, cy, r + 2 * u);
      g.fillStyle(PALETTE.zoneEdge, 1).fillPoints(
        [p(a, r), p(a + 2.5, r * 0.75), p(a - 2.5, r * 0.75)],
        true,
      );
    }
    this.text
      .setText(label)
      .setWordWrapWidth(this.wrap - (known ? r * 2 + 8 * u : 0), true)
      .setPosition(Math.round(known ? this.x + r * 2 + 8 * u : this.x), Math.round(cy))
      .setVisible(true);
  }
}
