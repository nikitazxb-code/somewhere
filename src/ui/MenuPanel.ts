import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { Button, MIN_BUTTON_CSS } from './Button';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

/** Строка меню: кнопка или регулятор «− значение +». */
export type MenuRow =
  | { kind: 'button'; id: string; text: string; primary?: boolean }
  | { kind: 'stepper'; id: string; label: string; value: string };

export interface MenuHooks {
  select(id: string): void;
  step(id: string, dir: -1 | 1): void;
  /** Esc или фон: закрыть (если меню можно закрыть). */
  close?(): void;
}

interface RowView {
  row: MenuRow;
  main: Button | null;
  minus: Button | null;
  plus: Button | null;
  label: Phaser.GameObjects.Text | null;
  value: Phaser.GameObjects.Text | null;
  y: number;
}

const ROW_GAP = 10;
const PANEL_W = 340;

/** Простое меню по центру: главное меню, пауза, настройки. Касание, мышь и клавиатура. */
export class MenuPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle | null;
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private note: Phaser.GameObjects.Text;
  private rows: RowView[] = [];
  private pressed: Button | null = null;
  private focus = 0;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private hooks: MenuHooks,
    private depth = 70,
    shade = true,
  ) {
    this.shade = shade
      ? scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.75).setOrigin(0).setDepth(depth).setVisible(false)
      : null;
    this.gfx = scene.add.graphics().setDepth(depth + 1);
    this.title = this.text(24).setOrigin(0.5);
    this.note = this.text(15).setOrigin(0.5, 0);
    this.setVisible(false);
  }

  private text(sizeCss: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(0, 0, '', {
        fontFamily: UI_FONT,
        color: css('uiText'),
        stroke: css('outline'),
        align: 'center',
      })
      .setData('sizeCss', sizeCss)
      .setDepth(this.depth + 3);
  }

  /** Показать меню; строки пересоздаются. */
  open(title: string, rows: MenuRow[], note = ''): void {
    this.clearRows();
    this.title.setText(title);
    this.note.setText(note);
    const d = this.depth + 2;
    for (const row of rows) {
      if (row.kind === 'button')
        this.rows.push({
          row,
          main: new Button(this.scene, row.text, !!row.primary, d),
          minus: null,
          plus: null,
          label: null,
          value: null,
          y: 0,
        });
      else
        this.rows.push({
          row,
          main: null,
          minus: new Button(this.scene, '−', false, d),
          plus: new Button(this.scene, '+', false, d),
          label: this.text(15).setText(row.label),
          value: this.text(16).setText(row.value),
          y: 0,
        });
    }
    this.focus = Math.min(this.focus, Math.max(0, this.rows.length - 1));
    this.visible = true;
    this.layout(this.size.w, this.size.h, this.size.u, this.safe);
  }

  /** Обновить значения регуляторов без пересоздания. */
  setValue(id: string, value: string): void {
    const r = this.rows.find((v) => v.row.id === id);
    if (r?.row.kind === 'stepper') {
      r.row.value = value;
      r.value?.setText(value);
    }
  }

  private clearRows(): void {
    for (const r of this.rows) {
      for (const b of [r.main, r.minus, r.plus]) b?.destroy();
      r.label?.destroy();
      r.value?.destroy();
    }
    this.rows = [];
    this.pressed = null;
  }

  setVisible(v: boolean): void {
    if (!v) {
      this.visible = false;
      this.clearRows();
      this.focus = 0;
    }
    this.shade?.setVisible(v);
    this.gfx.setVisible(v);
    this.title.setVisible(v);
    this.note.setVisible(v);
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    // Размер ещё не известен (до первой раскладки сцены)
    if (!this.visible || w < 100 * u) return;
    this.setVisible(true);
    this.shade?.setSize(w, h);
    for (const txt of [this.title, this.note, ...this.rows.flatMap((r) => [r.label, r.value])]) {
      if (!txt) continue;
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.2)));
    }
    const availW = w - safe.left - safe.right;
    const pw = Math.min(PANEL_W * u, availW - 24 * u);
    const cx = safe.left + availW / 2;
    const bh = MIN_BUTTON_CSS * u;
    const rowH = (r: RowView) => (r.row.kind === 'stepper' ? bh + 28 * u : bh);
    this.title.setWordWrapWidth(pw, true);
    this.note.setWordWrapWidth(pw, true);
    const head = this.title.height + (this.note.text ? this.note.height + 8 * u : 0) + 18 * u;
    const body = this.rows.reduce((s, r) => s + rowH(r) + ROW_GAP * u, 0);
    const total = head + body + 16 * u;
    const top = safe.top + Math.max(12 * u, (h - safe.top - safe.bottom - total) / 2);
    const g = this.gfx;
    g.clear();
    if (this.shade) {
      g.fillStyle(PALETTE.uiPanel, 0.97).fillRect(
        cx - pw / 2 - 16 * u,
        top - 12 * u,
        pw + 32 * u,
        total + 12 * u,
      );
      g.lineStyle(Math.max(2, Math.round(2 * u)), PALETTE.uiBorder, 1);
      g.strokeRect(cx - pw / 2 - 16 * u, top - 12 * u, pw + 32 * u, total + 12 * u);
    }
    this.title.setPosition(Math.round(cx), Math.round(top + this.title.height / 2));
    this.note.setPosition(Math.round(cx), Math.round(top + this.title.height + 8 * u));
    let y = top + head;
    this.rows.forEach((r, i) => {
      r.y = y;
      if (r.main) r.main.layout(cx, y + bh / 2, pw, u);
      else {
        r.label?.setPosition(Math.round(cx), Math.round(y + 10 * u));
        const by = y + 28 * u + bh / 2;
        const bw = Math.max(MIN_BUTTON_CSS * u, pw * 0.22);
        r.minus?.layout(cx - pw / 2 + bw / 2, by, bw, u);
        r.plus?.layout(cx + pw / 2 - bw / 2, by, bw, u);
        r.value?.setPosition(Math.round(cx), Math.round(by));
      }
      // Рамка фокуса для клавиатуры
      if (i === this.focus) {
        g.lineStyle(Math.max(1, Math.round(1.5 * u)), PALETTE.uiAccent, 0.9);
        g.strokeRect(cx - pw / 2 - 5 * u, y - 4 * u, pw + 10 * u, rowH(r) + 8 * u);
      }
      y += rowH(r) + ROW_GAP * u;
    });
  }

  private hit(x: number, y: number): Button | null {
    for (const r of this.rows) for (const b of [r.main, r.minus, r.plus]) if (b?.contains(x, y)) return b;
    return null;
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    this.pressed?.setPressed(true);
  }

  up(x: number, y: number): void {
    const was = this.pressed;
    this.pressed = null;
    was?.setPressed(false);
    if (!was || this.hit(x, y) !== was) return;
    const r = this.rows.find((v) => v.main === was || v.minus === was || v.plus === was);
    if (!r) return;
    if (r.main) this.hooks.select(r.row.id);
    else this.hooks.step(r.row.id, was === r.plus ? 1 : -1);
  }

  /** Клавиатура: стрелки, Enter и Пробел. Esc отдаётся наружу (без preventDefault). */
  key(e: KeyboardEvent): void {
    if (!this.visible || this.rows.length === 0) return;
    const r = this.rows[this.focus];
    switch (e.code) {
      case 'ArrowDown':
      case 'KeyS':
        this.focus = (this.focus + 1) % this.rows.length;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.focus = (this.focus - 1 + this.rows.length) % this.rows.length;
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'KeyA':
      case 'KeyD':
        if (r?.row.kind === 'stepper')
          this.hooks.step(r.row.id, e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : -1);
        return;
      case 'Enter':
      case 'Space':
        if (r?.row.kind === 'button') this.hooks.select(r.row.id);
        return;
      case 'Escape':
        this.hooks.close?.();
        return;
      default:
        return;
    }
    this.layout(this.size.w, this.size.h, this.size.u, this.safe);
  }
}
