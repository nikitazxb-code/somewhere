import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { Button, MIN_BUTTON_CSS } from './Button';
import { UI_FONT } from './font';
import type { Insets } from './safeArea';

/** Строка меню: кнопка, регулятор «− значение +», вкладки, клавиша управления или поясняющий текст. */
export type MenuRow =
  | {
      kind: 'button';
      id: string;
      text: string;
      primary?: boolean;
      /** Прижата к низу, не прокручивается. */ pinned?: boolean;
    }
  | { kind: 'stepper'; id: string; label: string; value: string }
  | { kind: 'tabs'; id: string; tabs: { id: string; text: string }[]; active: string }
  | { kind: 'bind'; id: string; label: string; value: string; active?: boolean }
  | { kind: 'note'; id: string; text: string };

export interface MenuHooks {
  /** Кнопка, клавиша управления или вкладка (id вкладки). */
  select(id: string): void;
  step(id: string, dir: -1 | 1): void;
  /** Esc или фон: закрыть (если меню можно закрыть). */
  close?(): void;
}

interface RowView {
  row: MenuRow;
  buttons: Button[];
  /** Для вкладок: id каждой кнопки. */
  ids: string[];
  texts: Phaser.GameObjects.Text[];
  y: number;
  h: number;
}

const ROW_GAP = 10;
const PANEL_W = 360;
/** Сдвиг пальца, после которого нажатие становится прокруткой, CSS-пиксели. */
const DRAG_CSS = 8;

/** Меню по центру: главное, пауза, настройки. Касание, мышь, колесо и клавиатура; длинный список прокручивается. */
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
  /** Прокрутка списка, реальные пиксели. */
  private scroll = 0;
  private maxScroll = 0;
  private view = { top: 0, bottom: 0, x: 0, w: 0 };
  private drag: { y: number; scroll: number; moved: boolean } | null = null;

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

  /** Показать меню; строки пересоздаются. keepScroll — не сбрасывать прокрутку (обновление того же экрана). */
  open(title: string, rows: MenuRow[], note = '', keepScroll = false): void {
    this.clearRows();
    if (!keepScroll) this.scroll = 0;
    this.title.setText(title);
    this.note.setText(note);
    const d = this.depth + 2;
    for (const row of rows) {
      const v: RowView = { row, buttons: [], ids: [], texts: [], y: 0, h: 0 };
      switch (row.kind) {
        case 'button':
          v.buttons.push(new Button(this.scene, row.text, !!row.primary, d));
          break;
        case 'stepper':
          v.buttons.push(new Button(this.scene, '−', false, d), new Button(this.scene, '+', false, d));
          v.texts.push(this.text(15).setText(row.label), this.text(16).setText(row.value));
          break;
        case 'tabs':
          for (const tab of row.tabs) {
            const b = new Button(this.scene, tab.text, tab.id === row.active, d);
            b.fontCss = 13;
            v.buttons.push(b);
            v.ids.push(tab.id);
          }
          break;
        case 'bind':
          v.buttons.push(new Button(this.scene, '', !!row.active, d));
          v.texts.push(
            this.text(15).setText(row.label).setOrigin(0, 0.5),
            this.text(15)
              .setText(row.value)
              .setOrigin(1, 0.5)
              .setColor(css(row.active ? 'uiAccent' : 'uiText')),
          );
          break;
        case 'note':
          v.texts.push(this.text(13).setText(row.text).setOrigin(0.5, 0).setColor(css('uiTextDim')));
          break;
      }
      this.rows.push(v);
    }
    this.focus = Math.min(this.focus, Math.max(0, this.rows.length - 1));
    if (!this.focusable(this.focus)) this.moveFocus(1);
    this.visible = true;
    this.relayout();
  }

  /** Обновить значение регулятора или клавиши без пересоздания. */
  setValue(id: string, value: string): void {
    const r = this.rows.find((v) => v.row.id === id);
    if (r?.row.kind === 'stepper' || r?.row.kind === 'bind') {
      r.row.value = value;
      r.texts[1]?.setText(value);
    }
  }

  private clearRows(): void {
    for (const r of this.rows) {
      for (const b of r.buttons) b.destroy();
      for (const t of r.texts) t.destroy();
    }
    this.rows = [];
    this.pressed = null;
    this.drag = null;
  }

  setVisible(v: boolean): void {
    if (!v) {
      this.visible = false;
      this.clearRows();
      this.focus = 0;
      this.scroll = 0;
    }
    this.shade?.setVisible(v);
    this.gfx.setVisible(v);
    this.title.setVisible(v);
    this.note.setVisible(v);
  }

  private relayout(): void {
    this.layout(this.size.w, this.size.h, this.size.u, this.safe);
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    // Размер ещё не известен (до первой раскладки сцены)
    if (!this.visible || w < 100 * u) return;
    this.setVisible(true);
    this.shade?.setSize(w, h);
    for (const txt of [this.title, this.note, ...this.rows.flatMap((r) => r.texts)]) {
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.2)));
    }
    const availW = w - safe.left - safe.right;
    const pw = Math.min(PANEL_W * u, availW - 32 * u);
    const cx = safe.left + availW / 2;
    const bh = MIN_BUTTON_CSS * u;
    this.title.setWordWrapWidth(pw, true);
    this.note.setWordWrapWidth(pw, true);
    for (const r of this.rows) {
      if (r.row.kind === 'note') r.texts[0]?.setWordWrapWidth(pw, true);
      r.h =
        r.row.kind === 'stepper'
          ? bh + 28 * u
          : r.row.kind === 'note'
            ? (r.texts[0]?.height ?? 0) + 4 * u
            : bh;
    }
    // Вкладки стоят на месте, остальное прокручивается
    const fixed = this.rows.filter((r) => r.row.kind === 'tabs');
    const pinned = this.rows.filter((r) => this.isPinned(r));
    const list = this.rows.filter((r) => r.row.kind !== 'tabs' && !this.isPinned(r));
    const foot = pinned.reduce((s, r) => s + r.h + ROW_GAP * u, 0);
    const head =
      (this.title.text ? this.title.height + 14 * u : 0) +
      (this.note.text ? this.note.height + 10 * u : 0) +
      fixed.reduce((s, r) => s + r.h + ROW_GAP * u, 0) +
      foot;
    const body = list.reduce((s, r) => s + r.h + ROW_GAP * u, 0);
    const availH = h - safe.top - safe.bottom - 24 * u;
    const total = Math.min(availH, head + body + 16 * u);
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
    let y = top;
    if (this.title.text) {
      this.title.setPosition(Math.round(cx), Math.round(y + this.title.height / 2));
      y += this.title.height + 14 * u;
    }
    if (this.note.text) {
      this.note.setPosition(Math.round(cx), Math.round(y));
      y += this.note.height + 10 * u;
    }
    for (const r of fixed) {
      r.y = y;
      y += r.h + ROW_GAP * u;
    }
    const viewTop = y;
    const viewBottom = top + total - 4 * u - foot;
    let fy = viewBottom + ROW_GAP * u;
    for (const r of pinned) {
      r.y = fy;
      fy += r.h + ROW_GAP * u;
    }
    this.view = { top: viewTop, bottom: viewBottom, x: cx - pw / 2, w: pw };
    this.maxScroll = Math.max(0, body - (viewBottom - viewTop));
    this.scroll = Math.min(this.maxScroll, Math.max(0, this.scroll));
    let ly = viewTop - this.scroll;
    for (const r of list) {
      r.y = ly;
      ly += r.h + ROW_GAP * u;
    }
    for (const r of this.rows) this.place(r, cx, pw, u, this.isFixed(r) || this.inView(r));
    // Рамка фокуса для клавиатуры
    const f = this.rows[this.focus];
    if (f && (this.isFixed(f) || this.inView(f))) {
      g.lineStyle(Math.max(1, Math.round(1.5 * u)), PALETTE.uiAccent, 0.9);
      g.strokeRect(cx - pw / 2 - 5 * u, f.y - 4 * u, pw + 10 * u, f.h + 8 * u);
    }
    // Полоса прокрутки
    if (this.maxScroll > 0) {
      const trackH = viewBottom - viewTop;
      const barH = Math.max(24 * u, (trackH * trackH) / (trackH + this.maxScroll));
      const by = viewTop + ((trackH - barH) * this.scroll) / this.maxScroll;
      g.fillStyle(PALETTE.uiBorder, 0.8).fillRect(cx + pw / 2 + 6 * u, by, Math.max(2, 3 * u), barH);
    }
  }

  private isPinned(r: RowView): boolean {
    return r.row.kind === 'button' && !!r.row.pinned;
  }

  /** Строка не прокручивается: вкладки сверху или прижатая кнопка снизу. */
  private isFixed(r: RowView): boolean {
    return r.row.kind === 'tabs' || this.isPinned(r);
  }

  private inView(r: RowView): boolean {
    return r.y >= this.view.top - 1 && r.y + r.h <= this.view.bottom + 1;
  }

  private place(r: RowView, cx: number, pw: number, u: number, show: boolean): void {
    for (const b of r.buttons) b.setVisible(show);
    for (const t of r.texts) t.setVisible(show);
    if (!show) return;
    const bh = MIN_BUTTON_CSS * u;
    const y = r.y;
    switch (r.row.kind) {
      case 'button':
        r.buttons[0]?.layout(cx, y + bh / 2, pw, u);
        break;
      case 'stepper': {
        r.texts[0]?.setPosition(Math.round(cx), Math.round(y + 10 * u));
        const by = y + 28 * u + bh / 2;
        const bw = Math.max(MIN_BUTTON_CSS * u, pw * 0.22);
        r.buttons[0]?.layout(cx - pw / 2 + bw / 2, by, bw, u);
        r.buttons[1]?.layout(cx + pw / 2 - bw / 2, by, bw, u);
        r.texts[1]?.setPosition(Math.round(cx), Math.round(by));
        break;
      }
      case 'tabs': {
        const n = r.buttons.length;
        const gap = 4 * u;
        const tw = (pw - gap * (n - 1)) / n;
        r.buttons.forEach((b, i) => b.layoutRect(cx - pw / 2 + i * (tw + gap), y, tw, bh, u));
        break;
      }
      case 'bind':
        r.buttons[0]?.layout(cx, y + bh / 2, pw, u);
        r.texts[0]?.setPosition(Math.round(cx - pw / 2 + 14 * u), Math.round(y + bh / 2));
        r.texts[1]?.setPosition(Math.round(cx + pw / 2 - 14 * u), Math.round(y + bh / 2));
        break;
      case 'note':
        r.texts[0]?.setPosition(Math.round(cx), Math.round(y));
        break;
    }
  }

  private hit(x: number, y: number): Button | null {
    for (const r of this.rows) {
      if (!this.isFixed(r) && !this.inView(r)) continue;
      for (const b of r.buttons) if (b.contains(x, y)) return b;
    }
    return null;
  }

  private insideList(x: number, y: number): boolean {
    const v = this.view;
    return y >= v.top && y <= v.bottom && x >= v.x - 24 * this.size.u && x <= v.x + v.w + 24 * this.size.u;
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    this.pressed?.setPressed(true);
    this.drag = this.maxScroll > 0 && this.insideList(x, y) ? { y, scroll: this.scroll, moved: false } : null;
  }

  /** Перетаскивание прокручивает длинный список. */
  move(_x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.abs(y - d.y) < DRAG_CSS * this.size.u) return;
    if (!d.moved) {
      d.moved = true;
      this.pressed?.setPressed(false);
      this.pressed = null;
    }
    this.scroll = d.scroll - (y - d.y);
    this.relayout();
  }

  /** Колесо мыши. */
  wheel(dy: number): void {
    if (!this.visible || this.maxScroll <= 0) return;
    this.scroll += dy;
    this.relayout();
  }

  up(x: number, y: number): void {
    this.drag = null;
    const was = this.pressed;
    this.pressed = null;
    was?.setPressed(false);
    if (!was || this.hit(x, y) !== was) return;
    const r = this.rows.find((v) => v.buttons.includes(was));
    if (!r) return;
    const i = r.buttons.indexOf(was);
    this.focus = this.rows.indexOf(r);
    if (r.row.kind === 'stepper') this.hooks.step(r.row.id, i === 1 ? 1 : -1);
    else if (r.row.kind === 'tabs') this.hooks.select(r.ids[i] ?? r.row.id);
    else this.hooks.select(r.row.id);
  }

  private focusable(i: number): boolean {
    const r = this.rows[i];
    return !!r && r.row.kind !== 'note';
  }

  private moveFocus(dir: 1 | -1): void {
    const n = this.rows.length;
    for (let k = 0; k < n; k++) {
      this.focus = (this.focus + dir + n) % n;
      if (this.focusable(this.focus)) break;
    }
    // Прокрутить к строке в фокусе
    const r = this.rows[this.focus];
    if (r && !this.isFixed(r)) {
      if (r.y < this.view.top) this.scroll -= this.view.top - r.y;
      else if (r.y + r.h > this.view.bottom) this.scroll += r.y + r.h - this.view.bottom;
    }
  }

  /** Клавиатура: стрелки, Enter и Пробел. Esc отдаётся наружу (без preventDefault). */
  key(e: KeyboardEvent): void {
    if (!this.visible || this.rows.length === 0) return;
    const r = this.rows[this.focus];
    switch (e.code) {
      case 'ArrowDown':
      case 'KeyS':
        this.moveFocus(1);
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.moveFocus(-1);
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'KeyA':
      case 'KeyD': {
        const dir = e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : -1;
        if (r?.row.kind === 'stepper') this.hooks.step(r.row.id, dir);
        else if (r?.row.kind === 'tabs') {
          const i = r.row.tabs.findIndex((tb) => tb.id === (r.row.kind === 'tabs' ? r.row.active : ''));
          const next = r.row.tabs[(i + dir + r.row.tabs.length) % r.row.tabs.length];
          if (next) this.hooks.select(next.id);
        }
        return;
      }
      case 'Enter':
      case 'Space':
        if (r?.row.kind === 'button' || r?.row.kind === 'bind') this.hooks.select(r.row.id);
        return;
      case 'Escape':
        this.hooks.close?.();
        return;
      default:
        return;
    }
    this.relayout();
  }
}
