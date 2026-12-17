import Phaser from 'phaser';
import { TEX } from '../art/textures';
import type { Vec2 } from '../input/moveVector';

export const MAX_DROPS = 40;
const PICKUP_RADIUS = 9;
const MAGNET_RADIUS = 26;
const MAGNET_SPEED = 140;
const LIFETIME = 180;
/** Добыча вылетает и падает, подбирать можно после паузы. */
const PICKUP_DELAY = 0.35;

export interface Drop {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  active: boolean;
  /** id предмета или null для золота. */
  item: string | null;
  count: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

/** Выпавшая добыча на земле: вылет, магнит к герою, подбор. */
export class Drops {
  private pool: Drop[] = [];

  constructor(private scene: Phaser.Scene) {}

  get activeCount(): number {
    let n = 0;
    for (const d of this.pool) if (d.active) n++;
    return n;
  }

  /** Бросить добычу из точки со случайным разлётом. */
  spawn(item: string | null, count: number, x: number, y: number, rand: () => number): void {
    let d = this.pool.find((q) => !q.active);
    if (!d) {
      if (this.pool.length < MAX_DROPS) {
        d = {
          img: this.scene.add.image(0, 0, TEX.coin),
          shadow: this.scene.add.image(0, 0, TEX.shadow).setScale(0.5, 0.5).setAlpha(0.4),
          active: false,
          item: null,
          count: 0,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          age: 0,
        };
        this.pool.push(d);
      } else {
        // Лимит: заменяем самую старую
        d = this.pool.reduce((a, b) => (a.age > b.age ? a : b));
      }
    }
    const a = rand() * Math.PI * 2;
    const sp = 30 + rand() * 40;
    Object.assign(d, { active: true, item, count, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0 });
    if (item) d.img.setTexture(TEX.items, item);
    else d.img.setTexture(TEX.coin);
    d.img.setVisible(true).setOrigin(0.5, 1);
    d.shadow.setVisible(true);
  }

  /** Обновление; onPickup вызывается для каждой подобранной добычи. */
  update(dt: number, player: Vec2 | null, onPickup: (d: Drop) => void): void {
    for (const d of this.pool) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age > LIFETIME) {
        this.hide(d);
        continue;
      }
      // Разлёт с трением
      const fr = Math.exp(-6 * dt);
      d.vx *= fr;
      d.vy *= fr;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (player && d.age > PICKUP_DELAY) {
        const dx = player.x - d.x;
        const dy = player.y - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist < PICKUP_RADIUS) {
          onPickup(d);
          this.hide(d);
          continue;
        }
        if (dist < MAGNET_RADIUS) {
          d.x += (dx / dist) * MAGNET_SPEED * dt;
          d.y += (dy / dist) * MAGNET_SPEED * dt;
        }
      }
      // Подпрыгивание на месте и полёт по дуге в начале
      const hop = d.age < PICKUP_DELAY ? Math.sin((d.age / PICKUP_DELAY) * Math.PI) * 8 : 0;
      const bob = Math.round(Math.sin(d.age * 4) * 1);
      d.img.setPosition(Math.round(d.x), Math.round(d.y - hop - bob)).setDepth(d.y);
      d.shadow.setPosition(Math.round(d.x), Math.round(d.y + 1)).setDepth(d.y - 0.5);
    }
  }

  private hide(d: Drop): void {
    d.active = false;
    d.img.setVisible(false);
    d.shadow.setVisible(false);
  }

  /** Убрать всю добычу с земли (смена мира). */
  clear(): void {
    for (const d of this.pool) if (d.active) this.hide(d);
  }

  destroy(): void {
    for (const d of this.pool) {
      d.img.destroy();
      d.shadow.destroy();
    }
    this.pool = [];
  }
}
