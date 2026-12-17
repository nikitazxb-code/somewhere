import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { mobTex, TEX } from '../art/textures';
import type { MobDef } from '../data/types';
import type { Vec2 } from '../input/moveVector';
import { createBrain, onHurt, type Brain } from '../systems/mobBrain';

const FLASH_TIME = 0.09;
const KNOCKBACK_TIME = 0.15;
/** Мобы тоже коротко неуязвимы после удара, чтобы один взмах не бил дважды. */
const MOB_INVULN = 0.2;

/** Моб из пула. Логика ИИ в mobBrain, здесь только состояние и внешний вид. */
export class Mob extends Phaser.GameObjects.Sprite {
  def!: MobDef;
  hp = 1;
  brain: Brain = createBrain({ x: 0, y: 0 });
  packId = 0;
  /** Метка для систем (например, хранитель подземелья); сбрасывается при спавне. */
  tag: string | null = null;
  /** Управляется не ИИ мобов, а отдельной системой (боссы). */
  controlled = false;
  /** Вне радиуса активности: ИИ не считается, спрайт скрыт. */
  asleep = false;
  dead = true;
  kb: Vec2 = { x: 0, y: 0 };
  kbTime = 0;
  flash = 0;
  invuln = 0;
  blocked = false;
  windingUp = false;
  private shadow: Phaser.GameObjects.Image;
  private telegraphBlink = 0;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0, TEX.shadow);
    scene.add.existing(this);
    this.shadow = scene.add.image(0, 0, TEX.shadow).setOrigin(0.5, 0.75).setAlpha(0.45);
    this.disable();
  }

  /** Радиус тела для попаданий (пиксели мира). */
  get radius(): number {
    return this.def.sprite.size * 0.36;
  }

  /** Центр тела (не ноги). */
  get cx(): number {
    return this.x;
  }

  get cy(): number {
    return this.y - this.def.sprite.size * 0.4;
  }

  get boxW(): number {
    return this.def.sprite.size >= 24 ? 12 : 8;
  }

  get boxH(): number {
    return this.def.sprite.size >= 24 ? 6 : 5;
  }

  spawn(def: MobDef, x: number, y: number, packId: number): void {
    this.tag = null;
    this.controlled = false;
    this.def = def;
    this.hp = def.hp;
    this.packId = packId;
    this.brain = createBrain({ x, y });
    this.brain.timer = 0.5;
    this.dead = false;
    this.asleep = false;
    this.kb = { x: 0, y: 0 };
    this.kbTime = 0;
    this.flash = 0;
    this.invuln = 0;
    this.windingUp = false;
    this.setTexture(mobTex(def.id), 0).setOrigin(0.5, (def.sprite.size - 1) / def.sprite.size);
    this.setPosition(x, y).setActive(true).setVisible(true).clearTint();
    this.shadow.setVisible(true).setScale(def.sprite.size / 16);
    this.syncVisuals();
  }

  disable(): void {
    this.dead = true;
    this.anims.stop();
    this.setActive(false).setVisible(false);
    this.shadow.setVisible(false);
  }

  setAsleep(v: boolean): void {
    this.asleep = v;
    this.setVisible(!v);
    this.shadow.setVisible(!v);
    if (v) this.anims.stop();
  }

  /** Урон и отброс. Возвращает true, если моб погиб. */
  hurt(amount: number, from: Vec2): boolean {
    if (this.dead || this.invuln > 0) return false;
    this.hp -= amount;
    this.flash = FLASH_TIME;
    this.invuln = MOB_INVULN;
    // Крупных отбрасывает слабее
    const force = this.def.sprite.size >= 24 ? 60 : 140;
    const dx = this.cx - from.x;
    const dy = this.cy - from.y;
    const len = Math.hypot(dx, dy) || 1;
    this.kb = { x: (dx / len) * force, y: (dy / len) * force };
    this.kbTime = KNOCKBACK_TIME;
    onHurt(this.brain);
    return this.hp <= 0;
  }

  tickTimers(dt: number): void {
    this.flash = Math.max(0, this.flash - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.kbTime = Math.max(0, this.kbTime - dt);
    this.telegraphBlink += dt;
  }

  /** Кадр, отражение, мигание и глубина по позиции. */
  syncVisuals(face?: Vec2 | null, moving = false): void {
    if (face && Math.abs(face.x) > 0.05) this.setFlipX(face.x < 0);
    if (this.windingUp) {
      this.anims.stop();
      this.setFrame(2);
    } else if (moving) this.anims.play(`${mobTex(this.def.id)}-walk`, true);
    else {
      this.anims.stop();
      this.setFrame(0);
    }
    // Белая вспышка от удара, жёлтое мигание при замахе
    if (this.flash > 0) this.setTintFill(PALETTE.white);
    else if (this.windingUp && Math.floor(this.telegraphBlink * 12) % 2 === 0)
      this.setTint(PALETTE.telegraph);
    else this.clearTint();
    this.shadow.setPosition(this.x, this.y);
    this.setDepth(this.y);
    this.shadow.setDepth(this.y - 0.5);
  }

  override destroy(fromScene?: boolean): void {
    this.shadow.destroy();
    super.destroy(fromScene);
  }
}
