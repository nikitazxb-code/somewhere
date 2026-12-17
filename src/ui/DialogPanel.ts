import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { Button } from './Button';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

const DEPTH = 60;
const MAX_OPTIONS = 3;

export interface DialogHooks {
  choose(i: number): void;
}

/** Окно разговора внизу экрана: имя, реплика и до трёх вариантов ответа. */
export class DialogPanel {
  visible = false;
  private gfx: Phaser.GameObjects.Graphics;
  private name: Phaser.GameObjects.Text;
  private body: Phaser.GameObjects.Text;
  private buttons: Button[] = [];
  private count = 0;
  private pressed = -1;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private hooks: DialogHooks,
  ) {
    this.gfx = scene.add.graphics().setDepth(DEPTH);
    this.name = this.text(17).setColor(css('uiAccent'));
    this.body = this.text(16);
    for (let i = 0; i < MAX_OPTIONS; i++) this.buttons.push(new Button(scene, '', false, DEPTH + 2));
    this.setVisible(false);
  }

  private text(sizeCss: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), align: 'left' })
      .setData('sizeCss', sizeCss)
      .setDepth(DEPTH + 1);
  }

  /** Показать реплику: имя говорящего, текст и подписи вариантов (уже переведены). */
  show(name: string, text: string, options: string[]): void {
    this.name.setText(name);
    this.body.setText(text);
    this.count = Math.min(MAX_OPTIONS, options.length);
    options.slice(0, MAX_OPTIONS).forEach((o, i) => this.buttons[i]?.setText(`${i + 1}. ${o}`));
    this.visible = true;
    this.refresh();
  }

  setVisible(v: boolean): void {
    if (v) {
      this.visible = true;
      this.refresh();
      return;
    }
    this.visible = false;
    for (const o of [this.gfx, this.name, this.body]) o.setVisible(false);
    for (const b of this.buttons) b.setVisible(false);
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    for (const txt of [this.name, this.body]) {
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.18)));
    }
    if (this.visible) this.refresh();
  }

  private refresh(): void {
    const { w, h, u } = this.size;
    const s = this.safe;
    const W = Math.min(640 * u, w - s.left - s.right - 16 * u);
    const x = Math.round(s.left + (w - s.left - s.right - W) / 2);
    const pad = 14 * u;
    const gap = 8 * u;
    const bh = 48 * u;
    // Варианты в ряд, если широкий экран, иначе столбиком
    const row = W / u >= 560;
    this.name.setPosition(x + pad, 0).setVisible(true);
    this.body.setWordWrapWidth(W - 2 * pad, true).setVisible(true);
    const textH = this.name.height + 6 * u + this.body.height;
    const optsH = row ? bh : this.count * bh + (this.count - 1) * gap;
    const H = pad + textH + 12 * u + optsH + pad;
    const y = Math.round(h - s.bottom - 8 * u - H);
    this.name.setY(Math.round(y + pad));
    this.body.setPosition(Math.round(x + pad), Math.round(this.name.y + this.name.height + 6 * u));
    const g = this.gfx.setVisible(true);
    g.clear();
    g.fillStyle(PALETTE.uiPanel, 0.96).fillRect(x, y, W, H);
    g.lineStyle(Math.max(2, Math.round(2 * u)), PALETTE.uiBorder, 1).strokeRect(x, y, W, H);
    const by = y + pad + textH + 12 * u;
    const bw = row ? (W - 2 * pad - (this.count - 1) * gap) / this.count : W - 2 * pad;
    this.buttons.forEach((b, i) => {
      const on = i < this.count;
      b.setVisible(on);
      if (!on) return;
      const bx = row ? x + pad + i * (bw + gap) : x + pad;
      b.layoutRect(bx, row ? by : by + i * (bh + gap), bw, bh, u);
    });
  }

  private hit(x: number, y: number): number {
    return this.buttons.findIndex((b, i) => i < this.count && b.contains(x, y));
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    this.buttons[this.pressed]?.setPressed(true);
  }

  up(x: number, y: number): void {
    const was = this.pressed;
    this.pressed = -1;
    for (const b of this.buttons) b.setPressed(false);
    if (was >= 0 && this.hit(x, y) === was) this.hooks.choose(was);
  }

  /** Выбор с клавиатуры (1–3). */
  pick(i: number): void {
    if (i < this.count) this.hooks.choose(i);
  }
}
