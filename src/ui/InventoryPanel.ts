import Phaser from 'phaser';
import { ICON_SIZE } from '../art/items';
import { css, PALETTE, type PaletteKey } from '../art/palette';
import { TEX } from '../art/textures';
import { GAME_DATA } from '../data/gameData';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { Button } from './Button';
import { UI_FONT } from './font';
import { cellRect, contains, inventoryLayout, type InventoryLayout, type Rect } from './inventoryLayout';
import {
  EQUIP_SLOTS,
  heroStatLines,
  itemAction,
  itemLines,
  RARITY_COLOR,
  sortedInventory,
  type EquipSlot,
  type Tone,
} from './itemInfo';
import type { Insets } from './safeArea';

const DEPTH = 50;
const INFO_LINES = 4;
const TONE_COLOR: Record<Tone, PaletteKey> = {
  normal: 'uiText',
  good: 'uiGood',
  bad: 'uiDanger',
  dim: 'uiTextDim',
};

type Selection = { kind: 'bag'; id: string } | { kind: 'slot'; slot: EquipSlot } | null;
type Target =
  { kind: 'close' | 'action' | 'prev' | 'next' } | { kind: 'cell'; i: number } | { kind: 'slot'; i: number };

interface Cell {
  img: Phaser.GameObjects.Image;
  count: Phaser.GameObjects.Text;
}

export interface InventoryHooks {
  /** Использовать расходник (лечение и сообщения делает игра). */
  use(id: string): void;
  notify(key: string, params?: Record<string, string | number>): void;
  close(): void;
}

/** Окно сумки: экипировка, статы, сетка предметов и описание выбранного. */
export class InventoryPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle;
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private level: Phaser.GameObjects.Text;
  private stats: Phaser.GameObjects.Text;
  private empty: Phaser.GameObjects.Text;
  private closeBtn: Button;
  private closeIcon: Phaser.GameObjects.Image;
  private slotIcons: Phaser.GameObjects.Image[];
  private cells: Cell[] = [];
  private infoName: Phaser.GameObjects.Text;
  private info: Phaser.GameObjects.Text[] = [];
  private actionBtn: Button;
  private actionVisible = false;
  private prevBtn: Button;
  private nextBtn: Button;
  private pageText: Phaser.GameObjects.Text;
  private L: InventoryLayout | null = null;
  private list: string[] = [];
  private page = 0;
  private pages = 1;
  private sel: Selection = null;
  private pressed: Target | null = null;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private hero: HeroState,
    private hooks: InventoryHooks,
  ) {
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.6).setOrigin(0).setDepth(DEPTH);
    this.gfx = scene.add.graphics().setDepth(DEPTH + 1);
    this.title = this.text(20).setOrigin(0, 0.5);
    this.level = this.text(13, 'uiTextDim').setOrigin(0, 0.5);
    this.stats = this.text(13).setOrigin(0, 0).setLineSpacing(4);
    this.empty = this.text(14, 'uiTextDim').setOrigin(0.5);
    this.closeBtn = new Button(scene, '', false, DEPTH + 2);
    this.closeIcon = scene.add.image(0, 0, TEX.icons, 'close').setDepth(DEPTH + 4);
    this.slotIcons = EQUIP_SLOTS.map(() => scene.add.image(0, 0, TEX.items).setDepth(DEPTH + 3));
    this.infoName = this.text(16).setOrigin(0, 0);
    for (let i = 0; i < INFO_LINES; i++) this.info.push(this.text(13).setOrigin(0, 0));
    this.actionBtn = new Button(scene, '', true, DEPTH + 2);
    this.prevBtn = new Button(scene, '<', false, DEPTH + 2);
    this.nextBtn = new Button(scene, '>', false, DEPTH + 2);
    this.pageText = this.text(13, 'uiTextDim').setOrigin(0.5);
    hero.changed.on(() => {
      if (this.visible) this.refresh();
    });
    this.setVisible(false);
  }

  private text(sizeCss: number, color: PaletteKey = 'uiText'): Phaser.GameObjects.Text {
    return this.scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css(color) })
      .setData('sizeCss', sizeCss)
      .setDepth(DEPTH + 3);
  }

  private allTexts(): Phaser.GameObjects.Text[] {
    return [
      this.title,
      this.level,
      this.stats,
      this.empty,
      this.infoName,
      this.pageText,
      ...this.info,
      ...this.cells.map((c) => c.count),
    ];
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    for (const txt of this.allTexts()) {
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.2)));
    }
    if (this.visible) this.refresh();
  }

  open(): void {
    this.sel = null;
    this.page = 0;
    this.visible = true;
    this.refresh();
  }

  /** Скрыть окно. Показ делает refresh: он знает, какие части видны. */
  setVisible(v: boolean): void {
    if (v) {
      this.visible = true;
      this.refresh();
      return;
    }
    this.visible = false;
    for (const o of [this.shade, this.gfx, this.closeIcon, ...this.allTexts(), ...this.slotIcons])
      o.setVisible(false);
    for (const c of this.cells) c.img.setVisible(false);
    for (const btn of [this.closeBtn, this.actionBtn, this.prevBtn, this.nextBtn]) btn.setVisible(false);
  }

  private ensureCells(n: number): void {
    while (this.cells.length < n) {
      const count = this.text(12)
        .setOrigin(1, 1)
        .setDepth(DEPTH + 4);
      const fs = Math.round(12 * this.size.u);
      count.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.25)));
      this.cells.push({ img: this.scene.add.image(0, 0, TEX.items).setDepth(DEPTH + 3), count });
    }
  }

  private slotItem(slot: EquipSlot): string | undefined {
    return slot === 'weapon' ? this.hero.weaponId : this.hero.equipped[slot];
  }

  /** Перерисовать всё по текущему состоянию героя. */
  refresh(): void {
    const { w, h, u } = this.size;
    const items = GAME_DATA.items;
    this.list = sortedInventory(this.hero.inventory, items);
    const L = inventoryLayout(w, h, u, this.safe, this.list.length);
    this.L = L;
    const perPage = L.grid.cols * L.grid.rows;
    this.pages = Math.max(1, Math.ceil(this.list.length / perPage));
    this.page = Math.min(this.page, this.pages - 1);
    if (this.sel?.kind === 'bag' && !this.list.includes(this.sel.id)) this.sel = null;

    this.shade.setSize(w, h);
    for (const o of [
      this.shade,
      this.gfx,
      this.closeIcon,
      this.title,
      this.stats,
      this.infoName,
      ...this.info,
    ])
      o.setVisible(true);
    this.closeBtn.setVisible(true);
    const g = this.gfx;
    g.clear();
    const p = L.panel;
    const b = Math.max(2, Math.round(2 * u));
    g.fillStyle(PALETTE.uiPanel, 0.97).fillRect(p.x, p.y, p.w, p.h);
    g.lineStyle(b, PALETTE.uiBorder, 1).strokeRect(p.x, p.y, p.w, p.h);
    g.fillStyle(PALETTE.uiBorder, 0.5).fillRect(
      p.x,
      L.slots[0] ? L.slots[0].y - 6 * u : p.y,
      p.w,
      Math.max(1, u),
    );

    this.title.setText(t('inv.title')).setPosition(L.titleX, L.titleY);
    const lvl =
      this.hero.xpNeeded > 0
        ? `${t('inv.level', { n: this.hero.level })} · ${t('inv.xp', { cur: this.hero.xp, need: this.hero.xpNeeded })}`
        : `${t('inv.level', { n: this.hero.level })} · ${t('inv.maxLevel')}`;
    this.level.setText(lvl).setPosition(Math.round(L.titleX + this.title.width + 14 * u), L.titleY);
    const c = L.close;
    this.closeBtn.layoutRect(c.x, c.y, c.w, c.h, u);
    this.closeIcon
      .setPosition(c.x + c.w / 2, c.y + c.h / 2)
      .setScale(Math.max(1, Math.round((c.w * 0.5) / 16)));
    // Уровень не влез в шапку (узкий экран): прячем опыт, он есть в HUD
    this.level.setVisible(this.level.x + this.level.width < c.x - 4 * u);

    const lines = heroStatLines(this.hero);
    this.stats
      .setText(L.portrait ? [`${lines[0]} · ${lines[1]}`, `${lines[2]} · ${lines[3]}`] : lines)
      .setPosition(L.stats.x, L.stats.y)
      .setWordWrapWidth(L.stats.wrap, true);

    // Слоты экипировки
    EQUIP_SLOTS.forEach((slot, i) => {
      const r = L.slots[i];
      const icon = this.slotIcons[i];
      if (!r || !icon) return;
      const id = this.slotItem(slot);
      const selected = this.sel?.kind === 'slot' && this.sel.slot === slot;
      this.drawCell(r, id, selected, true);
      if (id) {
        icon
          .setTexture(TEX.items, id)
          .setScale(this.iconScale(r.w))
          .setPosition(r.x + r.w / 2, r.y + r.h / 2);
        icon.setAlpha(1).setVisible(true);
      } else icon.setVisible(false);
    });

    // Сетка сумки
    this.ensureCells(perPage);
    this.cells.forEach((cell, k) => {
      const id = k < perPage ? this.list[this.page * perPage + k] : undefined;
      if (!id) {
        cell.img.setVisible(false);
        cell.count.setVisible(false);
        if (k < perPage) this.drawCell(cellRect(L, k), undefined, false, false);
        return;
      }
      const r = cellRect(L, k);
      this.drawCell(r, id, this.sel?.kind === 'bag' && this.sel.id === id, false);
      cell.img
        .setTexture(TEX.items, id)
        .setScale(this.iconScale(r.w))
        .setPosition(r.x + r.w / 2, r.y + r.h / 2)
        .setVisible(true);
      const n = this.hero.count(id);
      cell.count
        .setText(n > 1 ? String(n) : '')
        .setPosition(r.x + r.w - 3 * u, r.y + r.h - 1 * u)
        .setVisible(true);
    });
    this.empty
      .setText(t('inv.empty'))
      .setPosition(L.grid.x + (L.grid.cols * (L.grid.cell + L.grid.gap)) / 2, L.grid.y + L.grid.cell * 1.5)
      .setVisible(this.list.length === 0);

    const paged = this.pages > 1 && L.pager !== null;
    for (const o of [this.prevBtn, this.nextBtn, this.pageText]) o.setVisible(paged);
    if (L.pager) {
      this.prevBtn.layoutRect(L.pager.prev.x, L.pager.prev.y, L.pager.prev.w, L.pager.prev.h, u);
      this.nextBtn.layoutRect(L.pager.next.x, L.pager.next.y, L.pager.next.w, L.pager.next.h, u);
      this.pageText
        .setText(t('inv.page', { n: this.page + 1, total: this.pages }))
        .setPosition(L.pager.textX, L.pager.textY);
    }
    this.renderDetails(L);
    this.actionBtn.setVisible(this.actionVisible);
  }

  private iconScale(cell: number): number {
    return Math.max(1, Math.floor((cell * 0.78) / ICON_SIZE));
  }

  /** Ячейка: фон, рамка цвета редкости, рамка выбора. */
  private drawCell(r: Rect, id: string | undefined, selected: boolean, slot: boolean): void {
    const u = this.size.u;
    const g = this.gfx;
    const def = id ? GAME_DATA.items.get(id) : undefined;
    g.fillStyle(slot ? PALETTE.uiPanelLight : PALETTE.fog, slot ? 1 : 0.55).fillRect(r.x, r.y, r.w, r.h);
    const color = def ? PALETTE[RARITY_COLOR[def.rarity]] : PALETTE.uiBorder;
    g.lineStyle(Math.max(1, Math.round(1.5 * u)), color, def ? 0.95 : 0.35).strokeRect(r.x, r.y, r.w, r.h);
    if (selected) {
      const s = Math.max(2, Math.round(3 * u));
      g.lineStyle(s, PALETTE.uiAccent, 1).strokeRect(r.x - s, r.y - s, r.w + 2 * s, r.h + 2 * s);
    }
  }

  private renderDetails(L: InventoryLayout): void {
    const u = this.size.u;
    const d = L.details;
    const items = GAME_DATA.items;
    let id: string | undefined;
    let equipped = false;
    let action: string | null = null;
    if (this.sel?.kind === 'bag') {
      id = this.sel.id;
      const def = items.get(id);
      const a = def ? itemAction(def) : null;
      action = a === 'equip' ? t('inv.equip') : a === 'use' ? t('inv.use') : null;
    } else if (this.sel?.kind === 'slot') {
      id = this.slotItem(this.sel.slot);
      equipped = true;
      if (id && this.sel.slot !== 'weapon') action = t('inv.unequip');
    }
    const def = id ? items.get(id) : undefined;

    const btnW = L.portrait ? Math.min(150 * u, d.w * 0.42) : d.w;
    const textW = L.portrait && action ? d.w - btnW - 10 * u : d.w;
    this.infoName.setPosition(d.x, d.y).setWordWrapWidth(textW, true);
    if (def) {
      this.infoName.setText(t(`item.${def.id}`)).setColor(css(RARITY_COLOR[def.rarity]));
      const lines = itemLines(def, this.hero, items, equipped);
      if (equipped) lines.push({ text: t('inv.equipped'), tone: 'dim' });
      let y = d.y + this.infoName.height + 4 * u;
      this.info.forEach((txt, i) => {
        const line = lines[i];
        txt.setText(line ? line.text : '').setColor(css(TONE_COLOR[line?.tone ?? 'normal']));
        txt.setPosition(d.x, Math.round(y)).setWordWrapWidth(textW, true);
        y += txt.height + 2 * u;
      });
    } else {
      const slot = this.sel?.kind === 'slot' ? this.sel.slot : null;
      this.infoName
        .setText(slot ? t('inv.slotEmpty', { slot: t(`slot.${slot}`) }) : t('inv.pick'))
        .setColor(css('uiTextDim'));
      for (const txt of this.info) txt.setText('');
    }

    this.actionVisible = action !== null;
    if (action) {
      this.actionBtn.setText(action);
      const bh = 48 * u;
      if (L.portrait) this.actionBtn.layoutRect(d.x + d.w - btnW, d.y + (d.h - bh) / 2, btnW, bh, u);
      else this.actionBtn.layoutRect(d.x, d.y + d.h - bh, d.w, bh, u);
    }
  }

  private hit(x: number, y: number): Target | null {
    const L = this.L;
    if (!L) return null;
    if (contains(L.close, x, y)) return { kind: 'close' };
    if (this.actionVisible && this.actionBtn.contains(x, y)) return { kind: 'action' };
    if (L.pager && this.pages > 1) {
      if (contains(L.pager.prev, x, y)) return { kind: 'prev' };
      if (contains(L.pager.next, x, y)) return { kind: 'next' };
    }
    for (let i = 0; i < L.slots.length; i++) {
      const r = L.slots[i];
      if (r && contains(r, x, y)) return { kind: 'slot', i };
    }
    const perPage = L.grid.cols * L.grid.rows;
    for (let k = 0; k < perPage; k++)
      if (this.list[this.page * perPage + k] && contains(cellRect(L, k), x, y)) return { kind: 'cell', i: k };
    return null;
  }

  private buttonOf(tg: Target | null): Button | null {
    if (!tg) return null;
    if (tg.kind === 'close') return this.closeBtn;
    if (tg.kind === 'action') return this.actionBtn;
    if (tg.kind === 'prev') return this.prevBtn;
    if (tg.kind === 'next') return this.nextBtn;
    return null;
  }

  /** Нажатие: окно модальное, поглощает любое касание. */
  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    this.buttonOf(this.pressed)?.setPressed(true);
  }

  up(x: number, y: number): void {
    const was = this.pressed;
    this.pressed = null;
    this.buttonOf(was)?.setPressed(false);
    const now = this.hit(x, y);
    if (!was || !now || JSON.stringify(was) !== JSON.stringify(now)) return;
    this.activate(now);
  }

  private activate(tg: Target): void {
    const L = this.L;
    if (!L) return;
    switch (tg.kind) {
      case 'close':
        this.hooks.close();
        return;
      case 'action':
        this.doAction();
        return;
      case 'prev':
        this.page = (this.page - 1 + this.pages) % this.pages;
        break;
      case 'next':
        this.page = (this.page + 1) % this.pages;
        break;
      case 'slot': {
        const slot = EQUIP_SLOTS[tg.i];
        if (!slot) return;
        // Повторное нажатие на выбранный слот снимает броню
        if (this.sel?.kind === 'slot' && this.sel.slot === slot) this.doAction();
        else this.sel = { kind: 'slot', slot };
        break;
      }
      case 'cell': {
        const id = this.list[this.page * L.grid.cols * L.grid.rows + tg.i];
        if (!id) return;
        // Повторное нажатие на выбранный предмет: надеть или использовать
        if (this.sel?.kind === 'bag' && this.sel.id === id) this.doAction();
        else this.sel = { kind: 'bag', id };
        break;
      }
    }
    this.refresh();
  }

  private doAction(): void {
    const sel = this.sel;
    if (!sel) return;
    if (sel.kind === 'slot') {
      if (sel.slot === 'weapon') return;
      const id = this.hero.equipped[sel.slot];
      if (id && this.hero.unequip(sel.slot)) {
        this.hooks.notify('toast.unequipped', { name: `item.${id}` });
        this.sel = { kind: 'bag', id };
      }
    } else {
      const def = GAME_DATA.items.get(sel.id);
      if (!def) return;
      const a = itemAction(def);
      if (a === 'use') this.hooks.use(sel.id);
      else if (a === 'equip' && this.hero.equip(sel.id)) {
        this.hooks.notify('toast.equipped', { name: `item.${sel.id}` });
        this.sel = { kind: 'slot', slot: def.weapon ? 'weapon' : (def.armor?.slot ?? 'weapon') };
      }
    }
    this.refresh();
  }
}
