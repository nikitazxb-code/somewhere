import Phaser from 'phaser';
import { npcTex, TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import type { NpcDef } from '../data/types';
import type { Vec2 } from '../input/moveVector';
import { moveBox, type BlockedFn } from '../world/collision';
import type { Rng } from '../world/rng';

const SPEED = 26;
const BOX_W = 8;
const BOX_H = 5;

/** Житель деревни: бродит у дома, останавливается поговорить. */
export class Npc extends Phaser.GameObjects.Sprite {
  private shadow: Phaser.GameObjects.Image;
  private target: Vec2 | null = null;
  private wait = 0;
  /** Пока идёт разговор, житель стоит и смотрит на героя. */
  private talkTime = 0;
  /** Упёрся в препятствие: следующий шаг — в сторону, а не к дому. */
  private detour = false;
  /** Ушёл домой (ночь): не виден и не разговаривает. */
  away = false;

  constructor(
    scene: Phaser.Scene,
    readonly def: NpcDef,
    x: number,
    y: number,
    /** Радиус прогулки в пикселях (0 — стоит на месте). */
    private roam: number,
    private home: Vec2 = { x, y },
  ) {
    super(scene, x, y, npcTex(def.id), 0);
    scene.add.existing(this);
    this.setOrigin(0.5, 1);
    this.shadow = scene.add.image(x, y, TEX.shadow).setOrigin(0.5, 0.75).setAlpha(0.45);
    this.syncDepth();
  }

  /** Центр тела. */
  get cy(): number {
    return this.y - 7;
  }

  /** Распорядок дня: новая точка, вокруг которой житель гуляет. */
  setHome(home: Vec2, roam: number): void {
    this.home = home;
    this.roam = roam;
    this.target = null;
    this.wait = 0;
  }

  /** Далеко ли до точки распорядка (пиксели). */
  distanceHome(): number {
    return Math.hypot(this.home.x - this.x, this.home.y - this.y);
  }

  setAway(v: boolean): void {
    this.away = v;
    this.setVisible(!v);
    this.shadow.setVisible(!v);
  }

  /** Сразу оказаться в точке (площадка появилась вечером или ночью). */
  placeAt(p: Vec2): void {
    this.setPosition(p.x, p.y);
    this.target = null;
    this.syncDepth();
  }

  /** Повернуться к точке и постоять (разговор). */
  faceAndHold(p: Vec2, seconds = 4): void {
    this.setFlipX(p.x < this.x);
    this.talkTime = seconds;
    this.target = null;
    this.anims.stop();
    this.setFrame(0);
  }

  override update(dt: number, rng: Rng, blocked: BlockedFn): void {
    if (this.talkTime > 0) {
      this.talkTime -= dt;
      return;
    }
    if (this.roam <= 0 || this.away) return;
    if (!this.target) {
      this.wait -= dt;
      if (this.wait > 0) return;
      const a = rng.next() * Math.PI * 2;
      // Обход: шаг в сторону от препятствия, потом снова к дому
      const from = this.detour ? { x: this.x, y: this.y } : this.home;
      const r = this.detour ? TILE * (1 + rng.next() * 2) : rng.next() * this.roam;
      this.detour = false;
      this.target = { x: from.x + Math.cos(a) * r, y: from.y + Math.sin(a) * r };
    }
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 2) {
      this.stopWalk(rng);
      return;
    }
    const step = Math.min(d, SPEED * dt);
    const next = moveBox(
      { x: this.x, y: this.y, w: BOX_W, h: BOX_H },
      (dx / d) * step,
      (dy / d) * step,
      TILE,
      blocked,
    );
    // Упёрся в стену или дом: постоять и выбрать новую цель
    if (Math.hypot(next.x - this.x, next.y - this.y) < step * 0.3) {
      this.stopWalk(rng);
      this.detour = this.distanceHome() > this.roam + TILE;
      if (this.detour) this.wait = 0.3;
      return;
    }
    this.setPosition(next.x, next.y);
    this.setFlipX(dx < 0);
    this.anims.play(`${npcTex(this.def.id)}-walk`, true);
    this.syncDepth();
  }

  private stopWalk(rng: Rng): void {
    this.target = null;
    this.wait = 1.5 + rng.next() * 3;
    this.anims.stop();
    this.setFrame(0);
  }

  private syncDepth(): void {
    this.setDepth(this.y);
    this.shadow.setPosition(Math.round(this.x), Math.round(this.y + 1)).setDepth(this.y - 0.5);
  }

  override destroy(fromScene?: boolean): void {
    this.shadow.destroy();
    super.destroy(fromScene);
  }
}
