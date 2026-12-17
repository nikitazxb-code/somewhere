import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import { GAME_DATA } from '../data/gameData';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { Button } from './Button';
import { UI_FONT } from './font';
import { contains, type Rect } from './inventoryLayout';
import type { Insets } from './safeArea';

const DEPTH = 60;

interface Card {
  id: string;
  rect: Rect;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  desc: Phaser.GameObjects.Text;
  rank: Phaser.GameObjects.Text;
}

export interface PerkHooks {
  chosen(id: string): void;
  close(): void;
}

/** Выбор перка после нового уровня: три карточки и кнопка «Позже». */
export class PerkPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle;
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private subtitle: Phaser.GameObjects.Text;
  private later: Button;
  private cards: Card[] = [];
  private pressed: number | 'later' | null = null;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private hero: HeroState,
    private hooks: PerkHooks,
  ) {
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.75).setOrigin(0).setDepth(DEPTH);
    this.gfx = scene.add.graphics().setDepth(DEPTH + 1);
    this.title = this.text(26).setOrigin(0.5);
    this.subtitle = this.text(15).setOrigin(0.5).setColor(css('uiTextDim'));
    this.later = new Button(scene, t('perk.later'), false, DEPTH + 2);
    for (let i = 0; i < 3; i++)
      this.cards.push({
        id: '',
        rect: { x: 0, y: 0, w: 0, h: 0 },
        icon: scene.add.image(0, 0, TEX.items).setDepth(DEPTH + 3),
        name: this.text(16).setOrigin(0, 0),
        desc: this.text(13).setOrigin(0, 0),
        rank: this.text(12).setOrigin(0, 0).setColor(css('uiTextDim')),
      });
    this.setVisible(false);
  }

  private text(sizeCss: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), align: 'left' })
      .setData('sizeCss', sizeCss)
      .setDepth(DEPTH + 3);
  }

  open(offer: string[]): void {
    this.cards.forEach((c, i) => {
      c.id = offer[i] ?? '';
    });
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
    for (const o of [this.shade, this.gfx, this.title, this.subtitle]) o.setVisible(false);
    for (const c of this.cards) for (const o of [c.icon, c.name, c.desc, c.rank]) o.setVisible(false);
    this.later.setVisible(false);
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    const all = [this.title, this.subtitle, ...this.cards.flatMap((c) => [c.name, c.desc, c.rank])];
    for (const txt of all) {
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.18)));
    }
    if (this.visible) this.refresh();
  }

  private refresh(): void {
    const { w, h, u } = this.size;
    const s = this.safe;
    const cards = this.cards.filter((c) => c.id);
    const W = w - s.left - s.right;
    const H = h - s.top - s.bottom;
    // Карточки рядом, если хватает ширины, иначе столбиком
    const row = W / u >= 640 && W > H;
    const cw = row ? Math.min(220 * u, (W - 48 * u) / 3) : Math.min(380 * u, W - 32 * u);
    const ch = row ? 170 * u : 84 * u;
    const gap = 12 * u;
    const total = row
      ? cards.length * cw + (cards.length - 1) * gap
      : cards.length * ch + (cards.length - 1) * gap;
    const blockH = 80 * u + (row ? ch : total) + 24 * u + 48 * u;
    const top = s.top + Math.max(12 * u, (H - blockH) / 2);
    const cx = s.left + W / 2;

    this.shade.setSize(w, h).setVisible(true);
    this.title
      .setText(t('perk.title'))
      .setPosition(Math.round(cx), Math.round(top + 18 * u))
      .setVisible(true);
    this.subtitle
      .setText(t('perk.subtitle'))
      .setPosition(Math.round(cx), Math.round(top + 54 * u))
      .setVisible(true);

    const g = this.gfx.setVisible(true);
    g.clear();
    const y0 = top + 80 * u;
    const x0 = cx - (row ? total : cw) / 2;
    this.cards.forEach((c) => {
      for (const o of [c.icon, c.name, c.desc, c.rank]) o.setVisible(false);
    });
    cards.forEach((c, i) => {
      const def = GAME_DATA.perks.get(c.id);
      if (!def) return;
      const r: Rect = row
        ? { x: Math.round(x0 + i * (cw + gap)), y: Math.round(y0), w: Math.round(cw), h: Math.round(ch) }
        : { x: Math.round(x0), y: Math.round(y0 + i * (ch + gap)), w: Math.round(cw), h: Math.round(ch) };
      c.rect = r;
      const held = this.pressed === this.cards.indexOf(c);
      g.fillStyle(held ? PALETTE.uiPanelLight : PALETTE.uiPanel, 0.97).fillRect(r.x, r.y, r.w, r.h);
      g.lineStyle(Math.max(2, Math.round(2 * u)), held ? PALETTE.uiAccent : PALETTE.uiBorder, 1);
      g.strokeRect(r.x, r.y, r.w, r.h);
      const scale = Math.max(1, Math.round(3 * u));
      const rank = this.hero.perks.get(c.id) ?? 0;
      c.icon.setTexture(TEX.items, def.icon).setScale(scale).setVisible(true);
      c.name.setText(t(`perk.${c.id}.name`)).setVisible(true);
      c.desc.setText(t(`perk.${c.id}.desc`)).setVisible(true);
      c.rank.setText(t('perk.rank', { n: rank + 1, max: def.maxRank })).setVisible(true);
      const pad = 12 * u;
      if (row) {
        c.icon.setPosition(r.x + r.w / 2, r.y + pad + 20 * u);
        const tx = r.x + pad;
        const wrap = r.w - 2 * pad;
        c.name.setPosition(tx, r.y + 56 * u).setWordWrapWidth(wrap, true);
        c.desc.setPosition(tx, c.name.y + c.name.height + 4 * u).setWordWrapWidth(wrap, true);
        c.rank.setPosition(tx, r.y + r.h - pad - c.rank.height);
      } else {
        c.icon.setPosition(r.x + pad + 20 * u, r.y + r.h / 2);
        const tx = r.x + pad + 48 * u;
        const wrap = r.w - (tx - r.x) - pad;
        c.name.setPosition(tx, r.y + 8 * u).setWordWrapWidth(wrap, true);
        c.desc.setPosition(tx, c.name.y + c.name.height + 2 * u).setWordWrapWidth(wrap, true);
        c.rank.setPosition(tx, c.desc.y + c.desc.height + 2 * u);
      }
    });
    const by = y0 + (row ? ch : total) + 24 * u;
    this.later.setVisible(true);
    this.later.layoutRect(cx - 80 * u, by, 160 * u, 48 * u, u);
  }

  private hit(x: number, y: number): number | 'later' | null {
    if (this.later.contains(x, y)) return 'later';
    const i = this.cards.findIndex((c) => c.id && contains(c.rect, x, y));
    return i >= 0 ? i : null;
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    if (this.pressed === 'later') this.later.setPressed(true);
    else if (this.pressed !== null) this.refresh();
  }

  up(x: number, y: number): void {
    const was = this.pressed;
    this.pressed = null;
    this.later.setPressed(false);
    if (was !== null && was !== 'later') this.refresh();
    if (was === null || this.hit(x, y) !== was) return;
    if (was === 'later') this.hooks.close();
    else this.pick(was);
  }

  /** Выбор по номеру карточки (клавиши 1–3). */
  pick(i: number): void {
    const id = this.cards[i]?.id;
    if (id) this.hooks.chosen(id);
  }
}
