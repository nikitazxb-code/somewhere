import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TEX, heroFrame } from '../art/textures';
import { HIT_INVULN } from '../systems/combat';
import { facingOf, facingVector, normalize, type Facing, type Vec2 } from '../input/moveVector';

const SPEED = 80; // пикселей мира в секунду (5 тайлов)
const DODGE_SPEED = 230;
const DODGE_TIME = 0.18;
const DODGE_COOLDOWN = 0.6;
const KNOCKBACK_SPEED = 150;
const KNOCKBACK_TIME = 0.12;

/** Герой: движение, удар, уворот, ранение. Статы живут в HeroState. */
export class Player extends Phaser.GameObjects.Sprite {
  /** Коллизионный прямоугольник у ног (ширина, высота). */
  static readonly BOX_W = 8;
  static readonly BOX_H = 5;
  /** Множитель скорости (отладка). */
  speedMul = 1;
  /** Множитель скорости ходьбы от перков. */
  moveMul = 1;
  facing: Facing = 'down';
  private shadow: Phaser.GameObjects.Image;
  private slash: Phaser.GameObjects.Sprite;
  private dodgeLeft = 0;
  private dodgeCd = 0;
  private attackCd = 0;
  private dodgeDir: Vec2 = { x: 0, y: 1 };
  private slashDir: Vec2 = { x: 0, y: 1 };
  private hurtTime = 0;
  private extraInvuln = 0;
  private kb: Vec2 = { x: 0, y: 0 };
  private kbTime = 0;
  /** Бессмертие (отладка). */
  god = false;
  dead = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, TEX.hero, heroFrame('down', 0));
    scene.add.existing(this);
    // Начало координат у ног: столкновения считаются по ним
    this.setOrigin(0.5, 15 / 16);

    this.shadow = scene.add.image(x, y, TEX.shadow).setOrigin(0.5, 0.75).setAlpha(0.45);
    this.slash = scene.add.sprite(x, y, TEX.slash, 0).setVisible(false);
  }

  /** Неуязвим: уворот, недавний урон, бессмертие отладки или смерть. */
  get invulnerable(): boolean {
    return this.dead || this.god || this.dodgeLeft > 0 || this.hurtTime > 0 || this.extraInvuln > 0;
  }

  /** Центр тела (для попаданий и прицела). */
  get cy(): number {
    return this.y - 7;
  }

  get attackReady(): boolean {
    return this.attackCd <= 0 && !this.isDodging && !this.dead;
  }

  get isDodging(): boolean {
    return this.dodgeLeft > 0;
  }

  /** Обновляет состояние и возвращает желаемую скорость (пикс/с). Позицию двигает мир. */
  tick(dt: number, move: Vec2): Vec2 {
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    this.extraInvuln = Math.max(0, this.extraInvuln - dt);
    // Мигание при неуязвимости после урона
    const blink = this.hurtTime > 0 || this.extraInvuln > 0;
    this.setAlpha(blink && Math.floor((this.hurtTime + this.extraInvuln) * 20) % 2 === 0 ? 0.4 : 1);
    if (this.hurtTime > HIT_INVULN - 0.08) this.setTintFill(PALETTE.white);
    else this.clearTint();
    if (this.dead) return { x: 0, y: 0 };
    if (this.kbTime > 0) {
      this.kbTime -= dt;
      return this.kb;
    }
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
    const sp = SPEED * this.speedMul * this.moveMul;
    return { x: move.x * sp, y: move.y * sp };
  }

  /** После перемещения: тень, эффекты и сортировка по глубине. */
  syncVisuals(): void {
    this.shadow.setPosition(this.x, this.y);
    this.setDepth(this.y);
    this.shadow.setDepth(this.y - 0.5);
    if (this.slash.visible) {
      const f = this.slashDir;
      this.slash.setPosition(this.x + f.x * 10, this.y - 7 + f.y * 9);
      this.slash.setDepth(this.y + (f.y < -0.5 ? -1 : 1));
    }
  }

  /**
   * Удар в направлении dir. Ближний бой показывает взмах.
   * Кулдаун берётся из оружия. Возвращает false, если удар ещё не готов.
   */
  attack(dir: Vec2, cooldown: number, melee: boolean): boolean {
    if (!this.attackReady) return false;
    this.attackCd = cooldown;
    const d = Math.hypot(dir.x, dir.y) > 0.01 ? normalize(dir) : facingVector(this.facing);
    this.facing = facingOf(d, this.facing);
    this.setFrame(heroFrame(this.facing, 0));
    if (melee) {
      this.slashDir = d;
      this.slash.setRotation(Math.atan2(d.y, d.x)).setVisible(true).play('slash');
    }
    this.syncVisuals();
    return true;
  }

  /** Получение урона: отброс, вспышка и короткая неуязвимость. */
  hurt(from: Vec2): void {
    this.hurtTime = HIT_INVULN;
    const dx = this.x - from.x;
    const dy = this.cy - from.y;
    const len = Math.hypot(dx, dy) || 1;
    this.kb = { x: (dx / len) * KNOCKBACK_SPEED, y: (dy / len) * KNOCKBACK_SPEED };
    this.kbTime = KNOCKBACK_TIME;
    this.dodgeLeft = 0;
  }

  /** Дополнительная неуязвимость (после возрождения). */
  grantInvuln(sec: number): void {
    this.extraInvuln = sec;
  }

  die(): void {
    this.dead = true;
    this.anims.stop();
    this.setVisible(false);
    this.shadow.setVisible(false);
    this.slash.setVisible(false);
  }

  revive(x: number, y: number): void {
    this.dead = false;
    this.kbTime = 0;
    this.dodgeLeft = 0;
    this.hurtTime = 0;
    this.attackCd = 0;
    this.setPosition(x, y).setVisible(true).setAlpha(1).clearTint();
    this.shadow.setVisible(true);
    this.facing = 'down';
    this.setFrame(heroFrame('down', 0));
    this.syncVisuals();
  }

  /** Уворот по направлению; без направления по взгляду. */
  get dodgeReady(): boolean {
    return this.dodgeCd <= 0 && !this.isDodging && !this.dead && this.kbTime <= 0;
  }

  dodge(dir: Vec2 | null): boolean {
    if (!this.dodgeReady) return false;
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
