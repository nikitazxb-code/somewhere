import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { t } from '../systems/I18n';
import type { QuestState } from '../systems/QuestState';
import { SHARDS } from '../data/types';
import { Button } from './Button';
import { UI_FONT } from './font';
import { contains, type Rect } from './inventoryLayout';
import type { Insets } from './safeArea';

const DEPTH = 60;
const MAX_ROWS = 6;

export interface JournalHooks {
  track(key: string): void;
  close(): void;
}

interface Row {
  key: string;
  rect: Rect;
  title: Phaser.GameObjects.Text;
  desc: Phaser.GameObjects.Text;
}

/** Журнал: основной сюжет и поручения. Нажатие на строку — следить за целью. */
export class JournalPanel {
  visible = false;
  private shade: Phaser.GameObjects.Rectangle;
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private close: Button;
  private rows: Row[] = [];
  private pressed: string | null = null;
  private size = { w: 1, h: 1, u: 1 };
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(
    private scene: Phaser.Scene,
    private quests: QuestState,
    private hooks: JournalHooks,
  ) {
    this.shade = scene.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.7).setOrigin(0).setDepth(DEPTH);
    this.gfx = scene.add.graphics().setDepth(DEPTH + 1);
    this.title = this.text(20);
    this.close = new Button(scene, 'X', false, DEPTH + 2);
    for (let i = 0; i < MAX_ROWS; i++)
      this.rows.push({
        key: '',
        rect: { x: 0, y: 0, w: 0, h: 0 },
        title: this.text(16),
        desc: this.text(13),
      });
    quests.changed.on(() => {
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

  open(): void {
    this.visible = true;
    this.refresh();
  }

  setVisible(v: boolean): void {
    if (v) {
      this.open();
      return;
    }
    this.visible = false;
    for (const o of [this.shade, this.gfx, this.title]) o.setVisible(false);
    for (const r of this.rows) for (const o of [r.title, r.desc]) o.setVisible(false);
    this.close.setVisible(false);
  }

  layout(w: number, h: number, u: number, safe: Insets): void {
    this.size = { w, h, u };
    this.safe = safe;
    for (const txt of [this.title, ...this.rows.flatMap((r) => [r.title, r.desc])]) {
      const fs = Math.round((txt.getData('sizeCss') as number) * u);
      txt.setFontSize(fs).setStroke(css('outline'), Math.max(2, Math.round(fs * 0.18)));
    }
    if (this.visible) this.refresh();
  }

  /** Строки: ключ, заголовок, описание. */
  private entries(): { key: string; title: string; desc: string }[] {
    const q = this.quests;
    const shards = SHARDS.filter((s) => q.shards.has(s)).length;
    const out = [
      {
        key: 'main',
        title: t('journal.main'),
        desc: t(`journal.stage.${q.main}`, { n: shards }),
      },
    ];
    for (const s of q.open())
      out.push({
        key: s.key,
        title: t(`quest.${s.def.type}.title`),
        desc:
          s.status === 'ready'
            ? t('quest.returnTo')
            : t(`journal.side.${s.def.type}`, {
                n: s.progress,
                count: s.def.count,
                item: s.def.item ? t(`item.${s.def.item}`) : '',
              }),
      });
    return out.slice(0, MAX_ROWS);
  }

  private refresh(): void {
    const { w, h, u } = this.size;
    const s = this.safe;
    const W = Math.min(520 * u, w - s.left - s.right - 16 * u);
    const list = this.entries();
    const rowH = 64 * u;
    const gap = 6 * u;
    const H = 16 * u + 48 * u + list.length * (rowH + gap) + 12 * u;
    const x = Math.round(s.left + (w - s.left - s.right - W) / 2);
    const y = Math.round(s.top + Math.max(8 * u, (h - s.top - s.bottom - H) / 2));
    const pad = 14 * u;
    this.shade.setSize(w, h).setVisible(true);
    const g = this.gfx.setVisible(true);
    g.clear();
    g.fillStyle(PALETTE.uiPanel, 0.97).fillRect(x, y, W, H);
    g.lineStyle(Math.max(2, Math.round(2 * u)), PALETTE.uiBorder, 1).strokeRect(x, y, W, H);
    this.title
      .setText(t('journal.title'))
      .setOrigin(0, 0.5)
      .setPosition(Math.round(x + pad), Math.round(y + 16 * u + 20 * u))
      .setVisible(true);
    this.close.setVisible(true);
    this.close.layoutRect(x + W - pad - 48 * u, y + 12 * u, 48 * u, 48 * u, u);
    const top = y + 16 * u + 48 * u;
    this.rows.forEach((r, i) => {
      const e = list[i];
      r.key = e?.key ?? '';
      r.title.setVisible(!!e);
      r.desc.setVisible(!!e);
      if (!e) return;
      const rect: Rect = {
        x: Math.round(x + pad),
        y: Math.round(top + i * (rowH + gap)),
        w: Math.round(W - 2 * pad),
        h: Math.round(rowH),
      };
      r.rect = rect;
      const tracked = this.quests.tracked === e.key;
      const held = this.pressed === e.key;
      g.fillStyle(held ? PALETTE.uiPanelLight : PALETTE.shadow, 0.95).fillRect(
        rect.x,
        rect.y,
        rect.w,
        rect.h,
      );
      g.lineStyle(Math.max(1, Math.round(2 * u)), tracked ? PALETTE.uiAccent : PALETTE.uiBorder, 1);
      g.strokeRect(rect.x, rect.y, rect.w, rect.h);
      r.title
        .setText((tracked ? '▶ ' : '') + e.title)
        .setColor(css(tracked ? 'uiAccent' : 'uiText'))
        .setPosition(rect.x + 10 * u, rect.y + 6 * u);
      r.desc
        .setText(e.desc)
        .setColor(css('uiTextDim'))
        .setWordWrapWidth(rect.w - 20 * u, true)
        .setPosition(rect.x + 10 * u, r.title.y + r.title.height + 2 * u);
    });
  }

  private hit(px: number, py: number): string | null {
    if (this.close.contains(px, py)) return '__close';
    return this.rows.find((r) => r.key && contains(r.rect, px, py))?.key ?? null;
  }

  down(x: number, y: number): void {
    this.pressed = this.hit(x, y);
    this.close.setPressed(this.pressed === '__close');
    this.refresh();
  }

  up(x: number, y: number): void {
    const was = this.pressed;
    this.pressed = null;
    this.close.setPressed(false);
    if (was && this.hit(x, y) === was) {
      if (was === '__close') {
        this.hooks.close();
        return;
      }
      this.hooks.track(was);
    }
    if (this.visible) this.refresh();
  }
}
