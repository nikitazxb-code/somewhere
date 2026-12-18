import Phaser from 'phaser';
import type { IconName } from '../art/icons';
import { ICON_SIZE } from '../art/items';
import { css, PALETTE, type PaletteKey } from '../art/palette';
import { heroFrame, TEX } from '../art/textures';
import { GAME_DATA } from '../data/gameData';
import type { ItemDef } from '../data/types';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { Button } from './Button';
import { UI_FONT } from './font';
import {
  BAG_FILTERS,
  cellRect,
  contains,
  inventoryLayout,
  type BagFilter,
  type InventoryLayout,
  type Rect,
} from './inventoryLayout';
import {
  EQUIP_SLOTS,
  itemAction,
  itemFilter,
  itemLines,
  RARITY_COLOR,
  sortedInventory,
  type EquipSlot,
  type Tone,
} from './itemInfo';
import type { Insets } from './safeArea';

const DEPTH = 50;
const INFO_LINES = 5;
const TONE_COLOR: Record<Tone, PaletteKey> = {
  normal: 'uiText',
  good: 'uiGood',
  bad: 'uiDanger',
  dim: 'uiTextDim',
};
/** Иконки вкладок: «всё» — значок, остальные — типичный предмет из данных. */
const TAB_ICON: Record<BagFilter, { tex: 'icons' | 'items'; frame: string }> = {
  all: { tex: 'icons', frame: 'all' },
  weapon: { tex: 'items', frame: 'sword_iron' },
  armor: { tex: 'items', frame: 'helm_iron' },
  consumable: { tex: 'items', frame: 'potion_small' },
  other: { tex: 'items', frame: 'wood' },
};
const STAT_ICONS: readonly IconName[] = ['attack', 'shield', 'heart', 'speed'];
/** Точки на кадре героя 16×16 (вид спереди): куда тянутся линии от слотов. */
const BODY_POINT: Record<EquipSlot, [number, number]> = {
  weapon: [11.5, 10.5],
  head: [8, 2.5],
  chest: [8, 8.5],
  feet: [8, 13.5],
  shield: [4.5, 10.5],
};

type Selection = { kind: 'bag'; id: string } | { kind: 'slot'; slot: EquipSlot } | null;
type Target =
  | { kind: 'close' | 'action' | 'prev' | 'next' }
  | { kind: 'cell'; i: number }
  | { kind: 'slot'; i: number }
  | { kind: 'tab'; i: number };

interface Cell {
  img: Phaser.GameObjects.Image;
  count: Phaser.GameObjects.Text;
}

interface SlotView {
  icon: Phaser.GameObjects.Image;
  ghost: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  item: Phaser.GameObjects.Text;
}

export interface InventoryHooks {
  /** Использовать расходник (лечение и сообщения делает игра). */
  use(id: string): void;
  notify(key: string, params?: Record<string, string | number>): void;
  close(): void;
}

/** Длинный текст в одну строку: обрезаем с многоточием. */
function fitLine(txt: Phaser.GameObjects.Text, maxW: number): void {
  let s = txt.text;
  while (txt.width > maxW && s.length > 2) {
    s = s.slice(0, -1);
    txt.setText(`${s.trimEnd()}…`);
  }
}

/** Первый предмет данных для слота — его силуэт показывается в пустом слоте. */
function ghostFor(slot: EquipSlot): string | undefined {
  for (const d of GAME_DATA.items.values()) {
    if (slot === 'weapon' ? d.weapon : d.armor?.slot === slot) return d.id;
  }
  return undefined;
}

/**
 * Окно героя: снаряжение, фигура героя со статами, сумка с фильтрами и описание.
 * Касание выбирает, повторное касание надевает или использует; мышь показывает
 * описание при наведении; клавиатура: стрелки, Enter, цифры 1–5 для вкладок.
 */
export class InventoryPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle;
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private level: Phaser.GameObjects.Text;
  private gold: Phaser.GameObjects.Text;
  private coin: Phaser.GameObjects.Image;
  private empty: Phaser.GameObjects.Text;
  private captions: Phaser.GameObjects.Text[];
  private closeBtn: Button;
  private closeIcon: Phaser.GameObjects.Image;
  private slotViews: SlotView[];
  private doll: Phaser.GameObjects.Image;
  private dollWeapon: Phaser.GameObjects.Image;
  private dollShield: Phaser.GameObjects.Image;
  private statIcons: Phaser.GameObjects.Image[];
  private statTexts: Phaser.GameObjects.Text[];
  private tabIcons: Phaser.GameObjects.Image[];
  private tabCounts: Phaser.GameObjects.Text[];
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
  private filter: BagFilter = 'all';
  private page = 0;
  private pages = 1;
  private sel: Selection = null;
  /** Предмет под мышью: описание показывается без выбора. */
  private hover: Selection = null;
  private pressed: Target | null = null;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private hero: HeroState,
    private hooks: InventoryHooks,
  ) {
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.65).setOrigin(0).setDepth(DEPTH);
    this.gfx = scene.add.graphics().setDepth(DEPTH + 1);
    this.title = this.text(20).setOrigin(0, 0.5);
    this.level = this.text(13, 'uiTextDim').setOrigin(0, 0.5);
    this.gold = this.text(15, 'gold').setOrigin(1, 0.5);
    this.coin = scene.add
      .image(0, 0, TEX.coin)
      .setOrigin(1, 0.5)
      .setDepth(DEPTH + 3);
    this.empty = this.text(14, 'uiTextDim').setOrigin(0.5);
    this.captions = ['inv.gear', 'inv.hero', 'inv.bag'].map(() =>
      this.text(12, 'uiAccent').setOrigin(0, 0.5),
    );
    this.closeBtn = new Button(scene, '', false, DEPTH + 2);
    this.closeIcon = scene.add.image(0, 0, TEX.icons, 'close').setDepth(DEPTH + 4);
    this.slotViews = EQUIP_SLOTS.map((slot) => {
      const ghostId = ghostFor(slot);
      const ghost = scene.add
        .image(0, 0, TEX.items, ghostId)
        .setDepth(DEPTH + 2)
        .setTintFill(PALETTE.outline)
        .setAlpha(ghostId ? 0.55 : 0);
      return {
        icon: scene.add.image(0, 0, TEX.items).setDepth(DEPTH + 3),
        ghost,
        name: this.text(11, 'uiTextDim').setOrigin(0, 1),
        item: this.text(13).setOrigin(0, 0),
      };
    });
    this.doll = scene.add
      .image(0, 0, TEX.hero, heroFrame('down', 0))
      .setOrigin(0)
      .setDepth(DEPTH + 3);
    this.dollWeapon = scene.add
      .image(0, 0, TEX.items)
      .setOrigin(0.25, 0.8)
      .setDepth(DEPTH + 4);
    this.dollShield = scene.add.image(0, 0, TEX.items).setDepth(DEPTH + 4);
    this.statIcons = STAT_ICONS.map((n) =>
      scene.add
        .image(0, 0, TEX.icons, n)
        .setOrigin(0, 0.5)
        .setDepth(DEPTH + 3),
    );
    this.statTexts = STAT_ICONS.map(() => this.text(14).setOrigin(0, 0.5));
    this.tabIcons = BAG_FILTERS.map((f) =>
      scene.add
        .image(0, 0, TAB_ICON[f].tex === 'icons' ? TEX.icons : TEX.items, TAB_ICON[f].frame)
        .setDepth(DEPTH + 3),
    );
    this.tabCounts = BAG_FILTERS.map(() =>
      this.text(10, 'uiTextDim')
        .setOrigin(1, 1)
        .setDepth(DEPTH + 4),
    );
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
      this.gold,
      this.empty,
      this.infoName,
      this.pageText,
      ...this.captions,
      ...this.info,
      ...this.statTexts,
      ...this.tabCounts,
      ...this.slotViews.flatMap((s) => [s.name, s.item]),
      ...this.cells.map((c) => c.count),
    ];
  }

  private allImages(): Phaser.GameObjects.Image[] {
    return [
      this.closeIcon,
      this.coin,
      this.doll,
      this.dollWeapon,
      this.dollShield,
      ...this.statIcons,
      ...this.tabIcons,
      ...this.slotViews.flatMap((s) => [s.icon, s.ghost]),
      ...this.cells.map((c) => c.img),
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
    this.hover = null;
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
    for (const o of [this.shade, this.gfx, ...this.allTexts(), ...this.allImages()]) o.setVisible(false);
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

  private filtered(all: string[]): string[] {
    if (this.filter === 'all') return all;
    return all.filter((id) => {
      const d = GAME_DATA.items.get(id);
      return d ? itemFilter(d) === this.filter : false;
    });
  }

  /** Перерисовать всё по текущему состоянию героя. */
  refresh(): void {
    const { w, h, u } = this.size;
    const items = GAME_DATA.items;
    const all = sortedInventory(this.hero.inventory, items);
    this.list = this.filtered(all);
    const L = inventoryLayout(w, h, u, this.safe, this.list.length);
    this.L = L;
    const perPage = L.grid.cols * L.grid.rows;
    this.pages = Math.max(1, Math.ceil(this.list.length / perPage));
    this.page = Math.min(this.page, this.pages - 1);
    if (this.sel?.kind === 'bag' && !this.list.includes(this.sel.id)) this.sel = null;
    if (this.hover?.kind === 'bag' && !this.list.includes(this.hover.id)) this.hover = null;

    this.shade.setSize(w, h).setVisible(true);
    this.gfx.setVisible(true);
    this.closeBtn.setVisible(true);
    const g = this.gfx;
    g.clear();
    this.drawFrame(L);
    this.renderHeader(L, u);
    this.renderSlots(L, u);
    this.renderDoll(L, u);
    this.renderStats(L, u);
    this.renderTabs(L, all, u);
    this.renderGrid(L, perPage, u);
    this.renderDetails(L);
    this.actionBtn.setVisible(this.actionVisible);
  }

  /** Окно: тень, фон, рамка с уголками, шапка, подложки колонок. */
  private drawFrame(L: InventoryLayout): void {
    const u = this.size.u;
    const g = this.gfx;
    const p = L.panel;
    const b = Math.max(2, Math.round(2 * u));
    g.fillStyle(PALETTE.outline, 0.5).fillRect(p.x + 4 * u, p.y + 4 * u, p.w, p.h);
    g.fillStyle(PALETTE.uiPanel, 0.98).fillRect(p.x, p.y, p.w, p.h);
    g.fillStyle(PALETTE.uiPanelLight, 0.55).fillRect(p.x, p.y, p.w, Math.round(56 * u));
    g.lineStyle(b, PALETTE.uiBorder, 1).strokeRect(p.x, p.y, p.w, p.h);
    g.fillStyle(PALETTE.uiBorder, 0.6).fillRect(
      p.x,
      p.y + Math.round(56 * u),
      p.w,
      Math.max(1, Math.round(u)),
    );
    const c = Math.round(9 * u);
    g.fillStyle(PALETTE.uiAccent, 1);
    for (const [cx, cy, sx, sy] of [
      [p.x, p.y, 1, 1],
      [p.x + p.w, p.y, -1, 1],
      [p.x, p.y + p.h, 1, -1],
      [p.x + p.w, p.y + p.h, -1, -1],
    ] as const) {
      g.fillRect(sx > 0 ? cx : cx - c, sy > 0 ? cy : cy - b, c, b);
      g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - c, b, c);
    }
    // Подложка под героя: мягкий свет и постамент
    const d = L.doll;
    g.fillStyle(PALETTE.fog, 0.45).fillRect(d.x, d.y, d.w, d.h);
    for (let i = 4; i >= 1; i--)
      g.fillStyle(PALETTE.uiPanelLight, 0.12).fillEllipse(
        d.x + d.w / 2,
        d.y + d.h * 0.55,
        d.w * 0.22 * i,
        d.h * 0.2 * i,
      );
    g.lineStyle(Math.max(1, Math.round(u)), PALETTE.uiBorder, 0.5).strokeRect(d.x, d.y, d.w, d.h);
  }

  private renderHeader(L: InventoryLayout, u: number): void {
    this.title.setText(t('inv.title')).setPosition(L.titleX, L.titleY).setVisible(true);
    const lvl =
      this.hero.xpNeeded > 0
        ? `${t('inv.level', { n: this.hero.level })} · ${t('inv.xp', { cur: this.hero.xp, need: this.hero.xpNeeded })}`
        : `${t('inv.level', { n: this.hero.level })} · ${t('inv.maxLevel')}`;
    this.level.setText(lvl).setPosition(Math.round(L.titleX + this.title.width + 14 * u), L.titleY);
    const c = L.close;
    this.closeBtn.layoutRect(c.x, c.y, c.w, c.h, u);
    this.closeIcon
      .setPosition(c.x + c.w / 2, c.y + c.h / 2)
      .setScale(Math.max(1, Math.round((c.w * 0.5) / 16)))
      .setVisible(true);
    this.gold.setText(String(this.hero.gold)).setPosition(L.goldX, L.titleY).setVisible(true);
    this.coin
      .setScale(Math.max(1, Math.round(2 * u)))
      .setPosition(Math.round(L.goldX - this.gold.width - 6 * u), L.titleY)
      .setVisible(true);
    // Уровень прячем, если не влез между заголовком и золотом
    this.level.setVisible(this.level.x + this.level.width < this.coin.x - this.coin.displayWidth - 8 * u);
    const keys = ['inv.gear', 'inv.hero', 'inv.bag'];
    this.captions.forEach((txt, i) => {
      const at = L.captions[i];
      const key = keys[i] ?? 'inv.bag';
      const label =
        i === 2 && this.filter !== 'all' ? `${t(key)} · ${t(`inv.filter.${this.filter}`)}` : t(key);
      txt.setText(label.toUpperCase()).setVisible(at !== undefined);
      if (at) txt.setPosition(at.x, at.y);
    });
  }

  private renderSlots(L: InventoryLayout, u: number): void {
    const g = this.gfx;
    EQUIP_SLOTS.forEach((slot, i) => {
      const r = L.slots[i];
      const v = this.slotViews[i];
      if (!r || !v) return;
      const id = this.slotItem(slot);
      const def = id ? GAME_DATA.items.get(id) : undefined;
      const selected = this.sel?.kind === 'slot' && this.sel.slot === slot;
      const hovered = this.hover?.kind === 'slot' && this.hover.slot === slot;
      this.drawCell(r, id, selected, hovered, true);
      const s = this.iconScale(r.w);
      v.ghost
        .setScale(s)
        .setPosition(r.x + r.w / 2, r.y + r.h / 2)
        .setVisible(!id);
      if (id) {
        v.icon
          .setTexture(TEX.items, id)
          .setScale(s)
          .setPosition(r.x + r.w / 2, r.y + r.h / 2)
          .setVisible(true);
      } else v.icon.setVisible(false);
      // Подписи справа от слота (ландшафт)
      const labels = L.slotLabelW > 0;
      v.name.setVisible(labels);
      v.item.setVisible(labels);
      if (labels) {
        const lx = r.x + r.w + Math.round(8 * u);
        v.name.setText(t(`slot.${slot}`).toUpperCase()).setPosition(lx, Math.round(r.y + r.h * 0.46));
        v.item
          .setText(def ? t(`item.${def.id}`) : t('inv.none'))
          .setColor(css(def ? RARITY_COLOR[def.rarity] : 'uiTextDim'))
          .setPosition(lx, Math.round(r.y + r.h * 0.5));
        fitLine(v.item, L.slotLabelW);
      }
    });
    // Портрет: тонкие линии от слотов к частям тела
    if (L.portrait) {
      const k = this.dollScale(L);
      const [ix, iy] = this.dollOrigin(L, k);
      g.lineStyle(Math.max(1, Math.round(u)), PALETTE.uiBorder, 0.45);
      EQUIP_SLOTS.forEach((slot, i) => {
        const r = L.slots[i];
        if (!r) return;
        const [bx, by] = BODY_POINT[slot];
        const left = r.x < L.doll.x;
        const sx = left ? r.x + r.w : r.x;
        const sy = r.y + r.h / 2;
        const tx = ix + bx * k;
        const ty = iy + by * k;
        const mx = left ? L.doll.x + 6 * u : L.doll.x + L.doll.w - 6 * u;
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(mx, sy);
        g.lineTo(tx, ty);
        g.strokePath();
        g.fillStyle(PALETTE.uiAccent, 0.8).fillCircle(tx, ty, Math.max(1.5, 2 * u));
      });
    }
  }

  private dollScale(L: InventoryLayout): number {
    const d = L.doll;
    return Math.max(2, Math.floor(Math.min(d.w * 0.55, d.h * 0.8) / 16));
  }

  /** Левый верх кадра героя в окне. */
  private dollOrigin(L: InventoryLayout, k: number): [number, number] {
    const d = L.doll;
    return [Math.round(d.x + (d.w - 16 * k) / 2), Math.round(d.y + d.h * 0.92 - 15 * k)];
  }

  private renderDoll(L: InventoryLayout, u: number): void {
    const k = this.dollScale(L);
    const [ix, iy] = this.dollOrigin(L, k);
    const g = this.gfx;
    // Тень под ногами
    g.fillStyle(PALETTE.outline, 0.5).fillEllipse(ix + 8 * k, iy + 15 * k, 11 * k, 2.4 * k);
    g.lineStyle(Math.max(1, Math.round(u)), PALETTE.uiAccent, 0.35).strokeEllipse(
      ix + 8 * k,
      iy + 15 * k,
      15 * k,
      3.6 * k,
    );
    this.doll.setScale(k).setPosition(ix, iy).setVisible(true);
    const ik = Math.max(1, Math.round(k * 0.85));
    const wid = this.hero.weaponId;
    this.dollWeapon.setVisible(Boolean(wid));
    if (wid)
      this.dollWeapon
        .setTexture(TEX.items, wid)
        .setScale(ik)
        .setPosition(ix + BODY_POINT.weapon[0] * k, iy + BODY_POINT.weapon[1] * k);
    const sid = this.hero.equipped.shield;
    this.dollShield.setVisible(Boolean(sid));
    if (sid)
      this.dollShield
        .setTexture(TEX.items, sid)
        .setScale(ik)
        .setPosition(ix + BODY_POINT.shield[0] * k - 2 * k, iy + BODY_POINT.shield[1] * k);
  }

  private renderStats(L: InventoryLayout, u: number): void {
    const g = this.gfx;
    const h = this.hero;
    const values = [
      String(h.attackPower()),
      String(h.armorValue()),
      String(h.maxHp),
      t('inv.stat.speedShort', { n: h.attackCooldown().toFixed(2) }),
    ];
    L.stats.forEach((r, i) => {
      g.fillStyle(PALETTE.uiPanelLight, 0.9).fillRect(r.x, r.y, r.w, r.h);
      g.lineStyle(Math.max(1, Math.round(u)), PALETTE.uiBorder, 0.6).strokeRect(r.x, r.y, r.w, r.h);
      const icon = this.statIcons[i];
      const txt = this.statTexts[i];
      if (!icon || !txt) return;
      const s = Math.max(1, Math.floor((r.h * 0.7) / 16));
      icon
        .setScale(s)
        .setPosition(Math.round(r.x + 5 * u), Math.round(r.y + r.h / 2))
        .setVisible(true);
      txt
        .setText(values[i] ?? '')
        .setPosition(Math.round(r.x + 5 * u + icon.displayWidth + 6 * u), Math.round(r.y + r.h / 2))
        .setVisible(true);
    });
  }

  private renderTabs(L: InventoryLayout, all: string[], u: number): void {
    const g = this.gfx;
    BAG_FILTERS.forEach((f, i) => {
      const r = L.tabs[i];
      const icon = this.tabIcons[i];
      const cnt = this.tabCounts[i];
      if (!r || !icon || !cnt) return;
      const on = this.filter === f;
      const n =
        f === 'all'
          ? all.length
          : all.filter((id) => {
              const d = GAME_DATA.items.get(id);
              return d ? itemFilter(d) === f : false;
            }).length;
      g.fillStyle(on ? PALETTE.uiPanelLight : PALETTE.fog, on ? 1 : 0.6).fillRect(r.x, r.y, r.w, r.h);
      g.lineStyle(
        Math.max(1, Math.round((on ? 2 : 1) * u)),
        on ? PALETTE.uiAccent : PALETTE.uiBorder,
        on ? 1 : 0.5,
      );
      g.strokeRect(r.x, r.y, r.w, r.h);
      if (on)
        g.fillStyle(PALETTE.uiAccent, 1).fillRect(r.x, r.y + r.h - Math.round(3 * u), r.w, Math.round(3 * u));
      const base = TAB_ICON[f].tex === 'icons' ? 16 : ICON_SIZE;
      icon
        .setScale(Math.max(1, Math.floor((r.h * 0.6) / base)))
        .setPosition(Math.round(r.x + r.w / 2), Math.round(r.y + r.h / 2))
        .setAlpha(on || n > 0 ? 1 : 0.4)
        .setVisible(true);
      cnt
        .setText(n > 0 ? String(n) : '')
        .setPosition(r.x + r.w - Math.round(3 * u), r.y + r.h - Math.round(2 * u))
        .setVisible(true);
    });
  }

  private renderGrid(L: InventoryLayout, perPage: number, u: number): void {
    this.ensureCells(perPage);
    this.cells.forEach((cell, k) => {
      const id = k < perPage ? this.list[this.page * perPage + k] : undefined;
      if (!id) {
        cell.img.setVisible(false);
        cell.count.setVisible(false);
        if (k < perPage) this.drawCell(cellRect(L, k), undefined, false, false, false);
        return;
      }
      const r = cellRect(L, k);
      const selected = this.sel?.kind === 'bag' && this.sel.id === id;
      const hovered = this.hover?.kind === 'bag' && this.hover.id === id;
      this.drawCell(r, id, selected, hovered, false);
      // Отметка «лучше надетого» — зелёная стрелка в углу
      if (this.isUpgrade(id)) {
        const a = Math.round(6 * u);
        this.gfx
          .fillStyle(PALETTE.uiGood, 1)
          .fillTriangle(
            r.x + 3 * u,
            r.y + 3 * u + a,
            r.x + 3 * u + a,
            r.y + 3 * u + a,
            r.x + 3 * u + a / 2,
            r.y + 3 * u,
          );
      }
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
      .setText(this.filter === 'all' ? t('inv.empty') : t('inv.emptyFilter'))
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
  }

  /** Предмет в сумке лучше надетого в тот же слот. */
  private isUpgrade(id: string): boolean {
    const def = GAME_DATA.items.get(id);
    if (!def) return false;
    if (def.weapon) return def.weapon.damage > (this.hero.weapon?.damage ?? 0);
    if (def.armor) {
      const cur = this.hero.equipped[def.armor.slot];
      const curDef = cur ? (GAME_DATA.items.get(cur)?.armor?.defense ?? 0) : 0;
      return def.armor.defense > curDef;
    }
    return false;
  }

  private iconScale(cell: number): number {
    return Math.max(1, Math.floor((cell * 0.78) / ICON_SIZE));
  }

  /** Ячейка: фон, рамка цвета редкости, подсветка наведения и рамка выбора. */
  private drawCell(
    r: Rect,
    id: string | undefined,
    selected: boolean,
    hovered: boolean,
    slot: boolean,
  ): void {
    const u = this.size.u;
    const g = this.gfx;
    const def = id ? GAME_DATA.items.get(id) : undefined;
    g.fillStyle(slot ? PALETTE.uiPanelLight : PALETTE.fog, slot ? 1 : 0.55).fillRect(r.x, r.y, r.w, r.h);
    if (def) {
      // Мягкая заливка цветом редкости снизу
      g.fillStyle(PALETTE[RARITY_COLOR[def.rarity]], 0.16).fillRect(r.x, r.y + r.h * 0.55, r.w, r.h * 0.45);
    }
    if (hovered) g.fillStyle(PALETTE.white, 0.08).fillRect(r.x, r.y, r.w, r.h);
    const color = def ? PALETTE[RARITY_COLOR[def.rarity]] : PALETTE.uiBorder;
    g.lineStyle(Math.max(1, Math.round(1.5 * u)), color, def ? 0.95 : 0.35).strokeRect(r.x, r.y, r.w, r.h);
    if (selected) {
      const s = Math.max(2, Math.round(3 * u));
      g.lineStyle(s, PALETTE.uiAccent, 1).strokeRect(r.x - s, r.y - s, r.w + 2 * s, r.h + 2 * s);
    }
  }

  /** Что показывать в описании: наведённое мышью важнее выбранного. */
  private shown(): Selection {
    return this.hover ?? this.sel;
  }

  private renderDetails(L: InventoryLayout): void {
    const u = this.size.u;
    const d = L.details;
    const items = GAME_DATA.items;
    const g = this.gfx;
    g.fillStyle(PALETTE.fog, 0.45).fillRect(d.x, d.y, d.w, d.h);
    g.lineStyle(Math.max(1, Math.round(u)), PALETTE.uiBorder, 0.5).strokeRect(d.x, d.y, d.w, d.h);
    const pad = Math.round(8 * u);
    const show = this.shown();
    let id: string | undefined;
    let equipped = false;
    let action: string | null = null;
    if (show?.kind === 'bag') {
      id = show.id;
      const def = items.get(id);
      const a = def ? itemAction(def) : null;
      action = a === 'equip' ? t('inv.equip') : a === 'use' ? t('inv.use') : null;
    } else if (show?.kind === 'slot') {
      id = this.slotItem(show.slot);
      equipped = true;
      if (id && show.slot !== 'weapon') action = t('inv.unequip');
    }
    // Кнопка действует только для выбранного, не для наведённого
    if (show !== this.sel) action = null;
    const def = id ? items.get(id) : undefined;

    const bh = Math.round(44 * u);
    const side = L.portrait && action !== null;
    const btnW = side ? Math.min(150 * u, d.w * 0.4) : d.w - 2 * pad;
    const textW = (side ? d.w - btnW - 3 * pad : d.w - 2 * pad) | 0;
    const textBottom = side || !action ? d.y + d.h - pad : d.y + d.h - bh - 2 * pad;
    const x = d.x + pad;
    this.infoName
      .setPosition(x, d.y + pad)
      .setWordWrapWidth(textW, true)
      .setVisible(true);
    if (def) {
      this.infoName.setText(t(`item.${def.id}`)).setColor(css(RARITY_COLOR[def.rarity]));
      const lines = itemLines(def, this.hero, items, equipped);
      if (equipped) lines.push({ text: t('inv.equipped'), tone: 'dim' });
      if (this.isUpgrade(def.id) && !equipped) lines.push({ text: t('inv.better'), tone: 'good' });
      let y = d.y + pad + this.infoName.height + 4 * u;
      this.info.forEach((txt, i) => {
        const line = lines[i];
        txt.setText(line ? line.text : '').setColor(css(TONE_COLOR[line?.tone ?? 'normal']));
        txt.setPosition(x, Math.round(y)).setWordWrapWidth(textW, true);
        // Не влезает над кнопкой — прячем
        txt.setVisible(y + txt.height <= textBottom);
        y += txt.height + 2 * u;
      });
    } else {
      const slot = show?.kind === 'slot' ? show.slot : null;
      this.infoName
        .setText(slot ? t('inv.slotEmpty', { slot: t(`slot.${slot}`) }) : t('inv.pick'))
        .setColor(css('uiTextDim'));
      this.info.forEach((txt, i) => {
        txt.setText(i === 0 && !slot ? t('inv.tip') : '').setColor(css('uiTextDim'));
        txt
          .setPosition(x, Math.round(d.y + pad + this.infoName.height + 6 * u))
          .setWordWrapWidth(textW, true);
        txt.setVisible(i === 0);
      });
    }

    this.actionVisible = action !== null;
    if (action) {
      this.actionBtn.setText(action);
      if (side) this.actionBtn.layoutRect(d.x + d.w - btnW - pad, d.y + (d.h - bh) / 2, btnW, bh, u);
      else this.actionBtn.layoutRect(d.x + pad, d.y + d.h - bh - pad, btnW, bh, u);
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
    for (let i = 0; i < L.tabs.length; i++) {
      const r = L.tabs[i];
      if (r && contains(r, x, y)) return { kind: 'tab', i };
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

  /** Мышь без нажатия: описание предмета под курсором. */
  move(x: number, y: number): void {
    const L = this.L;
    if (!L) return;
    const tg = this.hit(x, y);
    let next: Selection = null;
    if (tg?.kind === 'cell') {
      const id = this.list[this.page * L.grid.cols * L.grid.rows + tg.i];
      if (id) next = { kind: 'bag', id };
    } else if (tg?.kind === 'slot') {
      const slot = EQUIP_SLOTS[tg.i];
      if (slot) next = { kind: 'slot', slot };
    }
    if (JSON.stringify(next) === JSON.stringify(this.hover)) return;
    this.hover = next;
    this.refresh();
  }

  /** Клавиатура: стрелки — выбор в сумке, Enter/Пробел — действие, 1–5 — вкладки. */
  key(e: KeyboardEvent): boolean {
    const L = this.L;
    if (!L) return false;
    const tab = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (tab >= 0) {
      this.activate({ kind: 'tab', i: tab });
      return true;
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      this.doAction();
      return true;
    }
    const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -L.grid.cols, ArrowDown: L.grid.cols }[e.code];
    if (dir === undefined || this.list.length === 0) return false;
    const cur = this.sel?.kind === 'bag' ? this.list.indexOf(this.sel.id) : -1;
    const next = cur < 0 ? 0 : Math.min(this.list.length - 1, Math.max(0, cur + dir));
    const id = this.list[next];
    if (!id) return false;
    this.sel = { kind: 'bag', id };
    this.hover = null;
    this.page = Math.floor(next / (L.grid.cols * L.grid.rows));
    this.refresh();
    return true;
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
      case 'tab': {
        const f = BAG_FILTERS[tg.i];
        if (!f) return;
        this.filter = f;
        this.page = 0;
        break;
      }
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
      const def: ItemDef | undefined = GAME_DATA.items.get(sel.id);
      if (!def) return;
      const a = itemAction(def);
      if (a === 'use') this.hooks.use(sel.id);
      else if (a === 'equip' && this.hero.equip(sel.id)) {
        this.hooks.notify('toast.equipped', { name: `item.${sel.id}` });
        this.sel = { kind: 'slot', slot: def.weapon ? 'weapon' : (def.armor?.slot ?? 'weapon') };
      }
    }
    this.hover = null;
    this.refresh();
  }
}
