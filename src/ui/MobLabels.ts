import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import type { Mob } from '../entities/Mob';
import { t } from '../systems/I18n';
import { UI_FONT } from './font';

/** Сколько подписей одновременно (раненых мобов на экране обычно немного). */
const MAX_LABELS = 16;

interface Label {
  root: Phaser.GameObjects.Container;
  gfx: Phaser.GameObjects.Graphics;
  name: Phaser.GameObjects.Text;
  hp: Phaser.GameObjects.Text;
  /** Что сейчас нарисовано, чтобы не перерисовывать каждый кадр. */
  key: string;
}

/**
 * Подписи над ранеными мобами: имя, уровень и полоска здоровья с числами.
 * Живут в мире, но масштабируются 1/zoom, поэтому текст рисуется
 * в реальных пикселях экрана и остаётся чётким.
 */
export class MobLabels {
  private labels: Label[] = [];

  constructor(private scene: Phaser.Scene) {}

  /** u — CSS-пиксель в реальных пикселях (dpr × масштаб интерфейса). */
  update(mobs: readonly Mob[], zoom: number, u: number): void {
    let used = 0;
    for (const m of mobs) {
      if (used >= MAX_LABELS) break;
      if (m.dead || m.asleep || m.controlled || m.hp >= m.def.hp) continue;
      const l = this.labels[used] ?? this.make();
      used++;
      this.draw(l, m, zoom, u);
    }
    for (let i = used; i < this.labels.length; i++) this.labels[i]?.root.setVisible(false);
  }

  destroy(): void {
    for (const l of this.labels) l.root.destroy();
    this.labels = [];
  }

  private make(): Label {
    const style = { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline') };
    const gfx = this.scene.add.graphics();
    const name = this.scene.add.text(0, 0, '', style).setOrigin(0.5, 1);
    const hp = this.scene.add.text(0, 0, '', style).setOrigin(0.5, 0.5);
    const root = this.scene.add.container(0, 0, [gfx, name, hp]).setDepth(5e5);
    const l: Label = { root, gfx, name, hp, key: '' };
    this.labels.push(l);
    return l;
  }

  private draw(l: Label, m: Mob, zoom: number, u: number): void {
    const hp = Math.max(0, Math.ceil(m.hp));
    const max = m.def.hp;
    // Полоска шире спрайта, но не меньше, чем нужно для чисел
    const w = Math.round(Math.max(64 * u, m.def.sprite.size * zoom * 1.1));
    const h = Math.round(12 * u);
    const key = `${m.def.id}|${hp}|${w}|${u}`;
    if (key !== l.key) {
      l.key = key;
      const g = l.gfx;
      g.clear();
      const b = Math.max(1, Math.round(u));
      g.fillStyle(PALETTE.outline, 1).fillRect(-w / 2 - b, -h - b, w + 2 * b, h + 2 * b);
      g.fillStyle(PALETTE.hpBarBack, 1).fillRect(-w / 2, -h, w, h);
      g.fillStyle(PALETTE.hpBar, 1).fillRect(-w / 2, -h, Math.max(1, Math.round((w * hp) / max)), h);

      const fsHp = Math.round(10 * u);
      l.hp.setFontSize(fsHp).setStroke(css('outline'), Math.max(2, Math.round(fsHp * 0.3)));
      l.hp.setText(`${hp} / ${max}`).setPosition(0, Math.round(-h / 2));
      const fsName = Math.round(12 * u);
      l.name.setFontSize(fsName).setStroke(css('outline'), Math.max(2, Math.round(fsName * 0.3)));
      l.name.setText(`${t(`mob.${m.def.id}`)} · ${t('mob.level', { n: m.def.level })}`);
      l.name.setPosition(0, -h - Math.round(3 * u));
    }
    // Над головой, с привязкой к реальному пикселю экрана
    const x = Math.round(m.x * zoom) / zoom;
    const y = Math.round((m.y - m.def.sprite.size - 2) * zoom) / zoom;
    l.root
      .setPosition(x, y)
      .setScale(1 / zoom)
      .setVisible(true);
  }
}
