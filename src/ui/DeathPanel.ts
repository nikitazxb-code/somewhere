import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { t } from '../systems/I18n';
import { Button } from './Button';
import { UI_FONT } from './font';

export type RespawnChoice = 'campfire' | 'here';

/** Экран смерти: заголовок и две крупные кнопки (костёр и возрождение за рекламу). */
export class DeathPanel {
  private shade: Phaser.GameObjects.Rectangle;
  private title: Phaser.GameObjects.Text;
  private subtitle: Phaser.GameObjects.Text;
  private campfire: Button;
  private here: Button;
  private pressedBtn: Button | null = null;
  visible = false;

  constructor(scene: Phaser.Scene) {
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.72).setOrigin(0).setDepth(40);
    const style = { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline'), align: 'center' };
    this.title = scene.add.text(0, 0, t('death.title'), style).setOrigin(0.5).setDepth(41);
    this.subtitle = scene.add
      .text(0, 0, t('death.subtitle'), { ...style, color: css('uiTextDim') })
      .setOrigin(0.5)
      .setDepth(41);
    this.campfire = new Button(scene, t('death.respawn'), true);
    this.here = new Button(scene, t('death.respawnHere'));
    this.setVisible(false);
  }

  layout(w: number, h: number, u: number): void {
    this.shade.setSize(w, h);
    const ts = Math.round(30 * u);
    this.title
      .setFontSize(ts)
      .setStroke(css('outline'), Math.round(ts * 0.15))
      .setPosition(Math.round(w / 2), Math.round(h * 0.3));
    this.subtitle
      .setFontSize(Math.round(15 * u))
      .setPosition(Math.round(w / 2), Math.round(h * 0.3 + 36 * u));
    this.subtitle.setWordWrapWidth(Math.min(w - 32 * u, 480 * u), true);
    const bw = Math.min(w - 40 * u, 300 * u);
    const by = Math.max(h * 0.3 + 90 * u, h * 0.55);
    this.campfire.layout(w / 2, by, bw, u);
    this.here.layout(w / 2, by + 64 * u, bw, u);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.shade.setVisible(v);
    this.title.setVisible(v);
    this.subtitle.setVisible(v);
    this.campfire.setVisible(v);
    this.here.setVisible(v);
    if (v) this.setBusy(false);
  }

  /** Пока идёт реклама, кнопки неактивны. */
  setBusy(busy: boolean): void {
    this.campfire.setEnabled(!busy);
    this.here.setEnabled(!busy);
  }

  /** Нажатие: подсветить кнопку под пальцем. Сработает при отпускании. */
  down(x: number, y: number): boolean {
    if (!this.visible) return false;
    this.pressedBtn = this.campfire.contains(x, y)
      ? this.campfire
      : this.here.contains(x, y)
        ? this.here
        : null;
    this.pressedBtn?.setPressed(true);
    return true;
  }

  /** Отпускание: выбор, если палец остался на той же кнопке. */
  up(x: number, y: number): RespawnChoice | null {
    const b = this.pressedBtn;
    this.pressedBtn = null;
    if (!b) return null;
    b.setPressed(false);
    if (!b.contains(x, y)) return null;
    return b === this.campfire ? 'campfire' : 'here';
  }
}
