import Phaser from 'phaser';
import { createAnimations, generateTextures } from '../art/textures';

/** Генерация текстур кодом, затем запуск игры. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);
    createAnimations(this);
    hideSplash();
    this.scene.start('Game');
    this.scene.launch('UI');
  }
}

function hideSplash(): void {
  const el = document.getElementById('splash');
  if (!el) return;
  el.style.opacity = '0';
  setTimeout(() => el.remove(), 300);
}
