import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import { GAME_DATA } from '../data/gameData';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { buyPrice, sellPrice } from '../systems/trade';
import { Button } from './Button';
import { UI_FONT } from './font';
import { contains, type Rect } from './inventoryLayout';
import { RARITY_COLOR, sortedInventory } from './itemInfo';
import type { Insets } from './safeArea';

const DEPTH = 60;
const MAX_ROWS = 7;
const ROW_CSS = 52;

export type TradeTab = 'buy' | 'sell';

export interface TradeHooks {
  buy(id: string): void;
  sell(id: string): void;
  close(): void;
}

interface Row {
  id: string;
  rect: Rect;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  price: Phaser.GameObjects.Text;
}

type Hit = 'buy' | 'sell' | 'prev' | 'next' | 'close' | number | null;

/** Сколько строк товаров помещается по высоте (чистая функция для тестов). */
export function tradeRowsFit(h: number, u: number): number {
  const free = h - 220 * u;
  return Math.max(2, Math.min(MAX_ROWS, Math.floor(free / ((ROW_CSS + 6) * u))));
}

/** Лавка: вкладки «Купить» и «Продать», строки с ценой, листание. Нажатие на строку — сделка. */
export class TradePanel {
  visible = false;
  tab: TradeTab = 'buy';
  private stock: string[] = [];
  private page = 0;
  private shade: Phaser.GameObjects.Rectangle;
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private gold: Phaser.GameObjects.Text;
  private note: Phaser.GameObjects.Text;
  private pageText: Phaser.GameObjects.Text;
  private tabBuy: Button;
  private tabSell: Button;
  private prev: Button;
  private next: Button;
  private close: Button;
  private rows: Row[] = [];
  private pressed: Hit = null;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private hero: HeroState,
    private hooks: TradeHooks,
  ) {
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.7).setOrigin(0).setDepth(DEPTH);
    this.gfx = scene.add.graphics().setDepth(DEPTH + 1);
    this.title = this.text(20).setOrigin(0, 0.5);
    this.gold = this.text(16).setOrigin(1, 0.5).setColor(css('gold'));
    this.note = this.text(13).setOrigin(0.5, 0.5).setColor(css('uiTextDim'));
    this.pageText = this.text(14).setOrigin(0.5, 0.5);
    this.tabBuy = new Button(scene, '', false, DEPTH + 2);
    this.tabSell = new Button(scene, '', false, DEPTH + 2);
    this.prev = new Button(scene, '<', false, DEPTH + 2);
    this.next = new Button(scene, '>', false, DEPTH + 2);
    this.close = new Button(scene, '', false, DEPTH + 2);
    for (let i = 0; i < MAX_ROWS; i++)
      this.rows.push({
        id: '',
        rect: { x: 0, y: 0, w: 0, h: 0 },
        icon: scene.add.image(0, 0, TEX.items).setDepth(DEPTH + 3),
        name: this.text(15).setOrigin(0, 0.5),
        price: this.text(15).setOrigin(1, 0.5).setColor(css('gold')),
      });
    hero.changed.on(() => {
      if (this.visible) this.refresh();
    });
    this.setVisible(false);
  }

  private text(sizeCss: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), align: 'left' })
      .setData('sizeCss', sizeCss)
      .setDepth(DEPTH + 3);
  }

  open(stock: string[], tab: TradeTab = 'buy'): void {
    this.stock = stock;
    this.tab = tab;
    this.page = 0;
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
    for (const o of [this.shade, this.gfx, this.title, this.gold, this.note, this.pageText])
      o.setVisible(false);
    for (const r of this.rows) for (const o of [r.icon, r.name, r.price]) o.setVisible(false);
    for (const b of this.allButtons()) b.setVisible(false);
  }

  private allButtons(): Button[] {
    return [this.tabBuy, this.tabSell, this.prev, this.next, this.close];
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    const texts = [
      this.title,
      this.gold,
      this.note,
      this.pageText,
      ...this.rows.flatMap((r) => [r.name, r.price]),
    ];
    for (const txt of texts) {
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.18)));
    }
    if (this.visible) this.refresh();
  }

  /** Товары текущей вкладки. */
  private entries(): string[] {
    if (this.tab === 'buy') return this.stock;
    // Квестовые предметы не продаются
    return sortedInventory(this.hero.inventory, GAME_DATA.items).filter(
      (id) => GAME_DATA.items.get(id)?.kind !== 'quest',
    );
  }

  private refresh(): void {
    const { w, h, u } = this.size;
    const s = this.safe;
    const W = Math.min(520 * u, w - s.left - s.right - 16 * u);
    const per = tradeRowsFit(h - s.top - s.bottom, u);
    const list = this.entries();
    const pages = Math.max(1, Math.ceil(list.length / per));
    this.page = Math.min(this.page, pages - 1);
    const rowH = ROW_CSS * u;
    const gap = 6 * u;
    const H = 16 * u + 44 * u + 56 * u + per * (rowH + gap) + 24 * u + 56 * u;
    const x = Math.round(s.left + (w - s.left - s.right - W) / 2);
    const y = Math.round(s.top + Math.max(8 * u, (h - s.top - s.bottom - H) / 2));
    const pad = 14 * u;

    this.shade.setSize(w, h).setVisible(true);
    const g = this.gfx.setVisible(true);
    g.clear();
    g.fillStyle(PALETTE.uiPanel, 0.97).fillRect(x, y, W, H);
    g.lineStyle(Math.max(2, Math.round(2 * u)), PALETTE.uiBorder, 1).strokeRect(x, y, W, H);

    const headY = y + 16 * u + 20 * u;
    this.title
      .setText(t('trade.title'))
      .setPosition(Math.round(x + pad), Math.round(headY))
      .setVisible(true);
    this.gold
      .setText(`${this.hero.gold}`)
      .setPosition(Math.round(x + W - pad - 56 * u), Math.round(headY))
      .setVisible(true);
    this.close.setText('X');
    this.close.setVisible(true);
    this.close.layoutRect(x + W - pad - 48 * u, headY - 24 * u, 48 * u, 48 * u, u);

    const tabY = y + 16 * u + 44 * u + 4 * u;
    const tw = (W - 2 * pad - 8 * u) / 2;
    this.tabBuy.setText(t('trade.buy'));
    this.tabSell.setText(t('trade.sell'));
    this.tabBuy.setVisible(true);
    this.tabSell.setVisible(true);
    this.tabBuy.layoutRect(x + pad, tabY, tw, 48 * u, u);
    this.tabSell.layoutRect(x + pad + tw + 8 * u, tabY, tw, 48 * u, u);
    this.tabBuy.setPressed(this.tab === 'buy' || this.pressed === 'buy');
    this.tabSell.setPressed(this.tab === 'sell' || this.pressed === 'sell');

    const listY = tabY + 56 * u;
    const shown = list.slice(this.page * per, this.page * per + per);
    const scale = Math.max(1, Math.round(2 * u));
    this.rows.forEach((r, i) => {
      const id = shown[i];
      const def = id ? GAME_DATA.items.get(id) : undefined;
      r.id = def ? def.id : '';
      for (const o of [r.icon, r.name, r.price]) o.setVisible(!!def);
      if (!def) return;
      const rect: Rect = {
        x: Math.round(x + pad),
        y: Math.round(listY + i * (rowH + gap)),
        w: Math.round(W - 2 * pad),
        h: Math.round(rowH),
      };
      r.rect = rect;
      const price = this.tab === 'buy' ? buyPrice(def) : sellPrice(def);
      const afford = this.tab === 'sell' || this.hero.gold >= price;
      const held = this.pressed === i;
      g.fillStyle(held ? PALETTE.uiPanelLight : PALETTE.shadow, 0.95).fillRect(
        rect.x,
        rect.y,
        rect.w,
        rect.h,
      );
      g.lineStyle(Math.max(1, Math.round(u)), held ? PALETTE.uiAccent : PALETTE.uiBorder, 1);
      g.strokeRect(rect.x, rect.y, rect.w, rect.h);
      const cy = rect.y + rect.h / 2;
      r.icon
        .setTexture(TEX.items, def.id)
        .setScale(scale)
        .setPosition(Math.round(rect.x + 26 * u), Math.round(cy));
      const count = this.tab === 'sell' ? this.hero.count(def.id) : 0;
      r.name
        .setText(t(`item.${def.id}`) + (count > 1 ? ` ×${count}` : ''))
        .setColor(css(RARITY_COLOR[def.rarity]))
        .setPosition(Math.round(rect.x + 52 * u), Math.round(cy));
      r.price
        .setText(`${price}`)
        .setColor(css(afford ? 'gold' : 'uiDanger'))
        .setPosition(Math.round(rect.x + rect.w - 12 * u), Math.round(cy));
    });

    const footY = listY + per * (rowH + gap) + 8 * u;
    const empty = list.length === 0;
    this.note
      .setText(empty ? t('trade.empty') : this.tab === 'sell' ? t('trade.sellHint') : '')
      .setPosition(Math.round(x + W / 2), Math.round(empty ? listY + rowH / 2 : footY + 6 * u))
      .setVisible(true);
    const multi = pages > 1;
    this.prev.setVisible(multi);
    this.next.setVisible(multi);
    this.pageText.setText(`${this.page + 1} / ${pages}`).setVisible(multi);
    if (multi) {
      const by = footY + 16 * u;
      this.prev.layoutRect(x + pad, by, 64 * u, 48 * u, u);
      this.next.layoutRect(x + W - pad - 64 * u, by, 64 * u, 48 * u, u);
      this.pageText.setPosition(Math.round(x + W / 2), Math.round(by + 24 * u));
      this.note.setY(Math.round(by - 6 * u));
    }
  }

  private hit(px: number, py: number): Hit {
    if (this.close.contains(px, py)) return 'close';
    if (this.tabBuy.contains(px, py)) return 'buy';
    if (this.tabSell.contains(px, py)) return 'sell';
    if (this.prev.contains(px, py)) return 'prev';
    if (this.next.contains(px, py)) return 'next';
    const i = this.rows.findIndex((r) => r.id && contains(r.rect, px, py));
    return i >= 0 ? i : null;
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    for (const [k, b] of [
      ['close', this.close],
      ['prev', this.prev],
      ['next', this.next],
    ] as const)
      b.setPressed(this.pressed === k);
    this.refresh();
  }

  up(x: number, y: number): void {
    const was = this.pressed;
    this.pressed = null;
    for (const b of [this.close, this.prev, this.next]) b.setPressed(false);
    if (was === null || this.hit(x, y) !== was) {
      this.refresh();
      return;
    }
    if (was === 'close') this.hooks.close();
    else if (was === 'buy' || was === 'sell') this.switchTab(was);
    else if (was === 'prev') this.page = Math.max(0, this.page - 1);
    else if (was === 'next') this.page += 1;
    else {
      const id = this.rows[was]?.id;
      if (id) (this.tab === 'buy' ? this.hooks.buy : this.hooks.sell)(id);
    }
    if (this.visible) this.refresh();
  }

  switchTab(tab: TradeTab): void {
    this.tab = tab;
    this.page = 0;
    this.refresh();
  }
}
