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
    if (this.roam <= 0) return;
    if (!this.target) {
      this.wait -= dt;
      if (this.wait > 0) return;
      const a = rng.next() * Math.PI * 2;
      const r = rng.next() * this.roam;
      this.target = { x: this.home.x + Math.cos(a) * r, y: this.home.y + Math.sin(a) * r };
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
