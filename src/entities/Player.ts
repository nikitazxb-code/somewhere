import Phaser from 'phaser';
import { TEX, heroFrame } from '../art/textures';
import { facingOf, facingVector, normalize, type Facing, type Vec2 } from '../input/moveVector';

const SPEED = 80; // пикселей мира в секунду (5 тайлов)
const DODGE_SPEED = 230;
const DODGE_TIME = 0.18;
const DODGE_COOLDOWN = 0.6;
const ATTACK_COOLDOWN = 0.35;

/** Герой: движение, взмах, уворот. Бой и статы появятся на этапе 3. */
export class Player extends Phaser.GameObjects.Sprite {
  /** Коллизионный прямоугольник у ног (ширина, высота). */
  static readonly BOX_W = 8;
  static readonly BOX_H = 5;
  /** Множитель скорости (отладка). */
  speedMul = 1;
  facing: Facing = 'down';
  private shadow: Phaser.GameObjects.Image;
  private slash: Phaser.GameObjects.Sprite;
  private dodgeLeft = 0;
  private dodgeCd = 0;
  private attackCd = 0;
  private dodgeDir: Vec2 = { x: 0, y: 1 };

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, TEX.hero, heroFrame('down', 0));
    scene.add.existing(this);
    // Начало координат у ног: столкновения считаются по ним
    this.setOrigin(0.5, 15 / 16);

    this.shadow = scene.add.image(x, y, TEX.shadow).setOrigin(0.5, 0.75).setAlpha(0.45);
    this.slash = scene.add.sprite(x, y, TEX.slash, 0).setVisible(false);
  }

  /** Неуязвимость на время уворота. */
  get invulnerable(): boolean {
    return this.dodgeLeft > 0;
  }

  get isDodging(): boolean {
    return this.dodgeLeft > 0;
  }

  /** Обновляет состояние и возвращает желаемую скорость (пикс/с). Позицию двигает мир. */
  tick(dt: number, move: Vec2): Vec2 {
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);
    if (this.dodgeLeft > 0) {
      this.dodgeLeft -= dt;
      return {
        x: this.dodgeDir.x * DODGE_SPEED * this.speedMul,
        y: this.dodgeDir.y * DODGE_SPEED * this.speedMul,
      };
    }
    this.facing = facingOf(move, this.facing);
    const moving = Math.hypot(move.x, move.y) > 0.01;
    if (moving) this.anims.play(`hero-walk-${this.facing}`, true);
    else {
      this.anims.stop();
      this.setFrame(heroFrame(this.facing, 0));
    }
    // Скорость анимации пропорциональна скорости стика
    this.anims.timeScale = moving ? Math.max(0.5, Math.hypot(move.x, move.y)) : 1;
    return { x: move.x * SPEED * this.speedMul, y: move.y * SPEED * this.speedMul };
  }

  /** После перемещения: тень, эффекты и сортировка по глубине. */
  syncVisuals(): void {
    this.shadow.setPosition(this.x, this.y);
    this.setDepth(this.y);
    this.shadow.setDepth(this.y - 0.5);
    if (this.slash.visible) {
      const f = facingVector(this.facing);
      this.slash.setPosition(this.x + f.x * 10, this.y - 7 + f.y * 9);
      this.slash.setDepth(this.y + (this.facing === 'up' ? -1 : 1));
    }
  }

  attack(): boolean {
    if (this.attackCd > 0 || this.isDodging) return false;
    this.attackCd = ATTACK_COOLDOWN;
    const angle = { right: 0, down: 90, left: 180, up: -90 }[this.facing];
    this.slash.setAngle(angle).setVisible(true).play('slash');
    this.syncVisuals();
    return true;
  }

  /** Уворот по направлению; без направления по взгляду. */
  dodge(dir: Vec2 | null): boolean {
    if (this.dodgeCd > 0 || this.isDodging) return false;
    const d = dir && Math.hypot(dir.x, dir.y) > 0.01 ? normalize(dir) : facingVector(this.facing);
    this.dodgeDir = d;
    this.facing = facingOf(d, this.facing);
    this.dodgeLeft = DODGE_TIME;
    this.dodgeCd = DODGE_COOLDOWN;
    const dust = this.scene.add.sprite(this.x, this.y - 2, TEX.dust, 0).setDepth(this.y - 1);
    dust.play('dust');
    dust.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => dust.destroy());
    return true;
  }
}
