import Phaser from 'phaser';
import { TEX } from '../art/textures';

const MAX_PUFFS = 12;

/** Пул одноразовых эффектов: облачко исчезновения. */
export class Effects {
  private puffs: Phaser.GameObjects.Sprite[] = [];

  constructor(private scene: Phaser.Scene) {}

  puff(x: number, y: number, scale = 1): void {
    let s = this.puffs.find((p) => !p.visible);
    if (!s) {
      if (this.puffs.length >= MAX_PUFFS) return;
      s = this.scene.add.sprite(0, 0, TEX.puff, 0).setVisible(false);
      this.puffs.push(s);
    }
    s.setPosition(Math.round(x), Math.round(y))
      .setScale(scale)
      .setDepth(y + 10)
      .setVisible(true);
    s.play('puff');
  }

  destroy(): void {
    for (const p of this.puffs) p.destroy();
    this.puffs = [];
  }
}
