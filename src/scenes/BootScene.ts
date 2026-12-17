import Phaser from 'phaser';
import { createAnimations, generateTextures } from '../art/textures';
import { hideSplash, setLoading } from '../ui/splash';

/** Генерация текстур кодом, затем запуск игры. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    setLoading(0.85);
    generateTextures(this);
    createAnimations(this);
    hideSplash();
    this.scene.start('Menu');
  }
}
