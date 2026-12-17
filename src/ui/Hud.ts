import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

const BAR_W = 128;
const HP_H = 11;
const ST_H = 6;
const XP_H = 4;

/** Здоровье, выносливость, опыт, уровень и золото в левом верхнем углу. */
export class Hud {
  private gfx: Phaser.GameObjects.Graphics;
  private hpText: Phaser.GameObjects.Text;
  private goldText: Phaser.GameObjects.Text;
  private levelText: Phaser.GameObjects.Text;
  private coin: Phaser.GameObjects.Image;
  private dirty = true;
  private x = 0;
  private y = 0;
  private u = 1;

  constructor(
    scene: Phaser.Scene,
    private hero: HeroState,
  ) {
    this.gfx = scene.add.graphics().setDepth(15);
    const style = { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') };
    this.hpText = scene.add.text(0, 0, '', style).setOrigin(0.5).setDepth(16);
    this.goldText = scene.add.text(0, 0, '', style).setOrigin(0, 0.5).setDepth(16);
    this.levelText = scene.add.text(0, 0, '', style).setOrigin(0, 0.5).setDepth(16);
    this.coin = scene.add.image(0, 0, TEX.coin).setOrigin(0, 0.5).setDepth(16);
    hero.changed.on(() => {
      this.dirty = true;
    });
  }

  layout(u: number, safe: Insets): void {
    this.u = u;
    this.x = Math.round(safe.left + 12 * u);
    this.y = Math.round(safe.top + 12 * u);
    const fs = Math.round(11 * u);
    this.hpText.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.25)));
    this.goldText
      .setFontSize(Math.round(14 * u))
      .setStroke(css('outline'), Math.max(2, Math.round(14 * u * 0.22)));
    this.levelText
      .setFontSize(Math.round(13 * u))
      .setStroke(css('outline'), Math.max(2, Math.round(13 * u * 0.22)));
    this.coin.setScale(Math.max(1, Math.round(2 * u)));
    this.dirty = true;
  }

  /** Нижняя граница HUD в реальных пикселях (для раскладки соседей). */
  get bottom(): number {
    return this.y + (HP_H + ST_H + XP_H + 33) * this.u;
  }

  update(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const { u, x, y } = this;
    const h = this.hero;
    const w = Math.round(BAR_W * u);
    const hpH = Math.round(HP_H * u);
    const stH = Math.round(ST_H * u);
    const gap = Math.round(3 * u);
    const b = Math.max(1, Math.round(u));
    const g = this.gfx;
    g.clear();
    // Здоровье
    g.fillStyle(PALETTE.outline, 0.9).fillRect(x - b, y - b, w + 2 * b, hpH + 2 * b);
    g.fillStyle(PALETTE.hpBarBack, 1).fillRect(x, y, w, hpH);
    g.fillStyle(PALETTE.hpBar, 1).fillRect(x, y, Math.round((w * h.hp) / h.maxHp), hpH);
    this.hpText.setText(`${Math.ceil(h.hp)} / ${h.maxHp}`).setPosition(x + w / 2, y + hpH / 2);
    // Выносливость
    const sy = y + hpH + gap;
    g.fillStyle(PALETTE.outline, 0.9).fillRect(x - b, sy - b, w + 2 * b, stH + 2 * b);
    g.fillStyle(PALETTE.staminaBarBack, 1).fillRect(x, sy, w, stH);
    g.fillStyle(PALETTE.staminaBar, 1).fillRect(x, sy, Math.round((w * h.stamina) / h.maxStamina), stH);
    // Опыт до следующего уровня
    const xy = sy + stH + gap;
    const xpH = Math.round(XP_H * u);
    const frac = h.xpNeeded > 0 ? h.xp / h.xpNeeded : 1;
    g.fillStyle(PALETTE.outline, 0.9).fillRect(x - b, xy - b, w + 2 * b, xpH + 2 * b);
    g.fillStyle(PALETTE.xpBarBack, 1).fillRect(x, xy, w, xpH);
    g.fillStyle(PALETTE.xpBar, 1).fillRect(x, xy, Math.round(w * frac), xpH);
    // Золото и уровень
    const gy = Math.round(xy + xpH + 14 * u);
    this.coin.setPosition(x, gy);
    this.goldText.setText(String(h.gold)).setPosition(Math.round(x + this.coin.displayWidth + 6 * u), gy);
    this.levelText.setText(t('hud.level', { n: h.level })).setPosition(Math.round(x + w * 0.55), gy);
  }

  setVisible(v: boolean): void {
    for (const o of [this.gfx, this.hpText, this.goldText, this.levelText, this.coin]) o.setVisible(v);
  }
}
