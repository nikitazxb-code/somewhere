import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { heroFrame, TEX } from '../art/textures';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

/** Размеры плашки в CSS-пикселях. */
const PAD = 6;
const PORTRAIT = 46;
const BAR_W = 132;
const HP_H = 14;
const ST_H = 6;
const XP_H = 5;
const GOLD_H = 16;
const PLATE_W = PAD + PORTRAIT + 8 + BAR_W + PAD;
const PLATE_H = PAD * 2 + HP_H + 4 + ST_H + 4 + XP_H + 5 + GOLD_H;
/** Кусок кадра героя с головой (x, y, w, h в пикселях спрайта). */
const FACE_CROP = [3, 0, 10, 9] as const;
/** Через сколько секунд «след урона» начинает догонять полосу. */
const TRAIL_DELAY = 0.45;
const TRAIL_SPEED = 0.9;

/**
 * Плашка героя в левом верхнем углу: портрет с уровнем, здоровье со следом урона,
 * выносливость, опыт и золото.
 */
export class Hud {
  private gfx: Phaser.GameObjects.Graphics;
  private face: Phaser.GameObjects.Image;
  private hpText: Phaser.GameObjects.Text;
  private goldText: Phaser.GameObjects.Text;
  private levelText: Phaser.GameObjects.Text;
  private xpText: Phaser.GameObjects.Text;
  private coin: Phaser.GameObjects.Image;
  private dirty = true;
  private x = 0;
  private y = 0;
  private u = 1;
  /** Доля здоровья, которую показывает «след урона». */
  private trail = 1;
  private trailWait = 0;
  private lastHp = -1;
  /** Пульс при низком здоровье и вспышка при лечении. */
  private pulse = 0;
  private healFlash = 0;

  constructor(
    scene: Phaser.Scene,
    private hero: HeroState,
  ) {
    this.gfx = scene.add.graphics().setDepth(15);
    this.face = scene.add.image(0, 0, TEX.hero, heroFrame('down', 0)).setOrigin(0).setDepth(16);
    this.face.setCrop(...FACE_CROP);
    const style = { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') };
    this.hpText = scene.add.text(0, 0, '', style).setOrigin(0.5).setDepth(16);
    this.goldText = scene.add.text(0, 0, '', style).setOrigin(0, 0.5).setDepth(16);
    this.levelText = scene.add
      .text(0, 0, '', { ...style, color: css('gold') })
      .setOrigin(0.5)
      .setDepth(17);
    this.xpText = scene.add
      .text(0, 0, '', { ...style, color: css('uiTextDim') })
      .setOrigin(1, 0.5)
      .setDepth(16);
    this.coin = scene.add.image(0, 0, TEX.coin).setOrigin(0, 0.5).setDepth(16);
    hero.changed.on(() => {
      this.dirty = true;
    });
  }

  layout(u: number, safe: Insets): void {
    this.u = u;
    this.x = Math.round(safe.left + 10 * u);
    this.y = Math.round(safe.top + 10 * u);
    const fit = (txt: Phaser.GameObjects.Text, sizeCss: number, stroke = 0.25) => {
      const fs = Math.round(sizeCss * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * stroke)));
    };
    fit(this.hpText, 11);
    fit(this.goldText, 13, 0.22);
    fit(this.levelText, 12, 0.3);
    fit(this.xpText, 10, 0.25);
    this.coin.setScale(Math.max(1, Math.round(1.5 * u)));
    this.face.setScale(Math.max(1, Math.floor(((PORTRAIT - 6) * u) / FACE_CROP[2])));
    this.dirty = true;
  }

  /** Нижняя граница HUD в реальных пикселях (для раскладки соседей). */
  get bottom(): number {
    return this.y + PLATE_H * this.u;
  }

  /** Правая граница HUD в реальных пикселях. */
  get right(): number {
    return this.x + PLATE_W * this.u;
  }

  update(dt = 0): void {
    const h = this.hero;
    const frac = h.maxHp > 0 ? Math.max(0, h.hp) / h.maxHp : 0;
    // След урона: стоит на месте, затем плавно догоняет; при лечении — вспышка
    if (this.lastHp >= 0 && h.hp > this.lastHp) this.healFlash = 1;
    if (h.hp !== this.lastHp) {
      if (frac >= this.trail) this.trail = frac;
      else this.trailWait = TRAIL_DELAY;
      this.lastHp = h.hp;
      this.dirty = true;
    }
    if (this.trail > frac) {
      if (this.trailWait > 0) this.trailWait -= dt;
      else this.trail = Math.max(frac, this.trail - TRAIL_SPEED * dt);
      this.dirty = true;
    }
    if (this.healFlash > 0) {
      this.healFlash = Math.max(0, this.healFlash - dt * 2.5);
      this.dirty = true;
    }
    if (frac <= 0.25 && frac > 0) {
      this.pulse += dt;
      this.dirty = true;
    }
    if (this.dirty) this.redraw(frac);
  }

  private redraw(frac: number): void {
    this.dirty = false;
    const { u, x, y } = this;
    const h = this.hero;
    const g = this.gfx;
    const b = Math.max(1, Math.round(u));
    const R = (v: number) => Math.round(v * u);
    g.clear();
    // Плашка: тень, фон, рамка с уголками
    const pw = R(PLATE_W);
    const ph = R(PLATE_H);
    g.fillStyle(PALETTE.outline, 0.45).fillRect(x + 2 * b, y + 2 * b, pw, ph);
    g.fillStyle(PALETTE.uiPanel, 0.82).fillRect(x, y, pw, ph);
    g.lineStyle(b, PALETTE.uiBorder, 0.9).strokeRect(x, y, pw, ph);
    const c = R(5);
    g.fillStyle(PALETTE.uiAccent, 1);
    for (const [cx, cy, sx, sy] of [
      [x, y, 1, 1],
      [x + pw, y, -1, 1],
      [x, y + ph, 1, -1],
      [x + pw, y + ph, -1, -1],
    ] as const) {
      g.fillRect(sx > 0 ? cx : cx - c, sy > 0 ? cy : cy - 2 * b, c, 2 * b);
      g.fillRect(sx > 0 ? cx : cx - 2 * b, sy > 0 ? cy : cy - c, 2 * b, c);
    }

    // Портрет: рамка, фон, голова героя, бейдж уровня
    const px = x + R(PAD);
    const py = y + R(PAD);
    const ps = R(PORTRAIT);
    g.fillStyle(PALETTE.uiPanelLight, 1).fillRect(px, py, ps, ps);
    g.fillStyle(PALETTE.tunicShade, 0.6).fillRect(px, py + ps / 2, ps, ps / 2);
    g.lineStyle(Math.max(2, R(2)), frac <= 0.25 ? PALETTE.uiDanger : PALETTE.uiBorder, 1).strokeRect(
      px,
      py,
      ps,
      ps,
    );
    const k = this.face.scaleX;
    this.face.setPosition(
      Math.round(px + (ps - FACE_CROP[2] * k) / 2 - FACE_CROP[0] * k),
      Math.round(py + ps - FACE_CROP[3] * k - R(2)),
    );
    const bw = R(26);
    const bh = R(15);
    const bx = px + ps - bw + R(6);
    const by = py + ps - bh + R(6);
    g.fillStyle(PALETTE.outline, 1).fillRect(bx - b, by - b, bw + 2 * b, bh + 2 * b);
    g.fillStyle(PALETTE.uiPanel, 1).fillRect(bx, by, bw, bh);
    g.lineStyle(b, PALETTE.gold, 1).strokeRect(bx, by, bw, bh);
    this.levelText.setText(String(h.level)).setPosition(Math.round(bx + bw / 2), Math.round(by + bh / 2));

    // Полосы справа от портрета
    const bx0 = px + ps + R(8);
    const w = R(BAR_W);
    const bar = (yy: number, hh: number, back: number, fill: number, f: number): void => {
      g.fillStyle(PALETTE.outline, 1).fillRect(bx0 - b, yy - b, w + 2 * b, hh + 2 * b);
      g.fillStyle(back, 1).fillRect(bx0, yy, w, hh);
      const fw = Math.round(w * Math.min(1, Math.max(0, f)));
      g.fillStyle(fill, 1).fillRect(bx0, yy, fw, hh);
      // Блик сверху и тень снизу — объём полосы
      if (fw > 0 && hh >= R(5)) {
        g.fillStyle(PALETTE.white, 0.22).fillRect(bx0, yy, fw, Math.max(1, Math.round(hh * 0.3)));
        g.fillStyle(PALETTE.outline, 0.25).fillRect(
          bx0,
          yy + hh - Math.max(1, Math.round(hh * 0.2)),
          fw,
          Math.max(1, Math.round(hh * 0.2)),
        );
      }
    };
    // Здоровье со следом урона
    const hy = py;
    const hpH = R(HP_H);
    g.fillStyle(PALETTE.outline, 1).fillRect(bx0 - b, hy - b, w + 2 * b, hpH + 2 * b);
    g.fillStyle(PALETTE.hpBarBack, 1).fillRect(bx0, hy, w, hpH);
    if (this.trail > frac)
      g.fillStyle(PALETTE.fireLight, 0.9).fillRect(bx0, hy, Math.round(w * this.trail), hpH);
    const low = frac <= 0.25 ? 0.5 + 0.5 * Math.sin(this.pulse * 8) : 0;
    bar(hy, hpH, PALETTE.hpBarBack, low > 0.6 ? PALETTE.flowerRed : PALETTE.hpBar, frac);
    if (this.healFlash > 0)
      g.fillStyle(PALETTE.uiGood, this.healFlash * 0.6).fillRect(bx0, hy, Math.round(w * frac), hpH);
    // Деления по 25%
    g.fillStyle(PALETTE.outline, 0.45);
    for (let i = 1; i < 4; i++) g.fillRect(bx0 + Math.round((w * i) / 4), hy, b, hpH);
    this.hpText
      .setText(`${Math.ceil(Math.max(0, h.hp))} / ${h.maxHp}`)
      .setPosition(bx0 + w / 2, hy + hpH / 2);
    // Выносливость
    const sy = hy + hpH + R(4);
    bar(sy, R(ST_H), PALETTE.staminaBarBack, PALETTE.staminaBar, h.stamina / h.maxStamina);
    // Опыт
    const xy = sy + R(ST_H) + R(4);
    const xf = h.xpNeeded > 0 ? h.xp / h.xpNeeded : 1;
    bar(xy, R(XP_H), PALETTE.xpBarBack, PALETTE.xpBar, xf);
    // Золото и опыт числом
    const gy = Math.round(xy + R(XP_H) + R(5) + R(GOLD_H) / 2);
    this.coin.setPosition(bx0, gy);
    this.goldText.setText(String(h.gold)).setPosition(Math.round(bx0 + this.coin.displayWidth + 5 * u), gy);
    this.xpText
      .setText(h.xpNeeded > 0 ? t('hud.xp', { cur: h.xp, need: h.xpNeeded }) : t('inv.maxLevel'))
      .setPosition(bx0 + w, gy);
  }

  setVisible(v: boolean): void {
    for (const o of [this.gfx, this.face, this.hpText, this.goldText, this.levelText, this.xpText, this.coin])
      o.setVisible(v);
  }
}
