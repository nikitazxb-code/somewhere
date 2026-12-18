import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import type { ProjectileKind } from '../data/types';
import type { Vec2 } from '../input/moveVector';

export const MAX_PROJECTILES = 40;
const HIT_RADIUS = 5;

export type ProjectileOwner = 'player' | 'mob';

export interface Projectile {
  img: Phaser.GameObjects.Sprite;
  active: boolean;
  owner: ProjectileOwner;
  kind: ProjectileKind;
  vx: number;
  vy: number;
  left: number;
  /** Сила атаки (урон оружия + бонус уровня); броня вычитается при попадании. */
  power: number;
  /** Высота полёта над землёй: снаряд рисуется выше тени. */
  z: number;
}

export interface ProjectileHooks {
  /** Тайл задерживает снаряд (дерево, камень). */
  blocksShot(tx: number, ty: number): boolean;
  /** Попытка попадания в цель; true — снаряд исчезает. */
  hit(p: Projectile, x: number, y: number, radius: number): boolean;
  /** Снаряд исчез (для эффекта). */
  burst(p: Projectile, x: number, y: number): void;
}

const TEX_OF: Record<ProjectileKind, string> = {
  arrow: TEX.arrow,
  fireball: TEX.fireball,
  spit: TEX.spit,
  frost: TEX.frost,
};

/** Пул снарядов: стрелы, огненные шары, плевки. */
export class Projectiles {
  private pool: Projectile[] = [];

  constructor(private scene: Phaser.Scene) {}

  get activeCount(): number {
    let n = 0;
    for (const p of this.pool) if (p.active) n++;
    return n;
  }

  /** Выстрел из точки (центр тела) в направлении dir. */
  fire(
    owner: ProjectileOwner,
    kind: ProjectileKind,
    from: Vec2,
    dir: Vec2,
    speed: number,
    range: number,
    power: number,
  ): void {
    let p = this.pool.find((q) => !q.active);
    if (!p) {
      if (this.pool.length >= MAX_PROJECTILES) return;
      p = {
        img: this.scene.add.sprite(0, 0, TEX_OF[kind]),
        active: false,
        owner,
        kind,
        vx: 0,
        vy: 0,
        left: 0,
        power: 0,
        z: 0,
      };
      this.pool.push(p);
    }
    const len = Math.hypot(dir.x, dir.y) || 1;
    p.active = true;
    p.owner = owner;
    p.kind = kind;
    p.vx = (dir.x / len) * speed;
    p.vy = (dir.y / len) * speed;
    p.left = range;
    p.power = power;
    p.img.setTexture(TEX_OF[kind]).setPosition(from.x, from.y).setVisible(true).setActive(true);
    p.img.setRotation(kind === 'arrow' ? Math.atan2(p.vy, p.vx) : 0);
    if (kind === 'fireball') p.img.play('fireball');
    else p.img.anims.stop();
    p.img.setDepth(from.y + 8);
  }

  update(dt: number, hooks: ProjectileHooks): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      const step = Math.hypot(p.vx, p.vy) * dt;
      const x = p.img.x + p.vx * dt;
      const y = p.img.y + p.vy * dt;
      p.left -= step;
      p.img.setPosition(x, y).setDepth(y + 8);
      // Препятствие проверяем у «земли» под снарядом
      if (hooks.blocksShot(Math.floor(x / TILE), Math.floor((y + 6) / TILE))) {
        this.kill(p, hooks);
        continue;
      }
      if (hooks.hit(p, x, y, HIT_RADIUS)) {
        this.kill(p, hooks);
        continue;
      }
      if (p.left <= 0) this.kill(p, hooks);
    }
  }

  private kill(p: Projectile, hooks: ProjectileHooks): void {
    hooks.burst(p, p.img.x, p.img.y);
    p.active = false;
    p.img.setVisible(false).setActive(false);
    p.img.anims.stop();
  }

  clear(): void {
    for (const p of this.pool) {
      p.active = false;
      p.img.setVisible(false).setActive(false);
    }
  }

  destroy(): void {
    for (const p of this.pool) p.img.destroy();
    this.pool = [];
  }
}
