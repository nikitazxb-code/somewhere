import Phaser from 'phaser';
import { drawDust, drawShadow, drawSlash } from './effects';
import { drawHero, HERO_FRAMES, HERO_SIZE, type HeroDir } from './hero';
import { drawIcon, ICON_NAMES } from './icons';
import type { PixelCanvas } from './PixelCanvas';
import { drawTileset, TILE } from './tiles';

export const TEX = {
  hero: 'hero',
  tiles: 'tiles',
  shadow: 'shadow',
  slash: 'slash',
  dust: 'dust',
  icons: 'icons',
} as const;

export type HeroFacing = 'down' | 'up' | 'left' | 'right';
export const HERO_FACINGS: readonly HeroFacing[] = ['down', 'up', 'left', 'right'];

export function heroFrame(facing: HeroFacing, i: number): string {
  return `${facing}-${i}`;
}

/** Склеивает кадры в одну canvas-текстуру по горизонтали и именует кадры. */
function addStrip(scene: Phaser.Scene, key: string, frames: PixelCanvas[], names?: string[]): void {
  const first = frames[0];
  if (!first) throw new Error(`addStrip: нет кадров для ${key}`);
  const w = first.width;
  const h = first.height;
  const canvas = document.createElement('canvas');
  canvas.width = w * frames.length;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');
  frames.forEach((f, i) => f.blit(ctx, i * w, 0));
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.addCanvas(key, canvas);
  if (!tex) throw new Error(`Не удалось создать текстуру ${key}`);
  frames.forEach((_, i) => tex.add(names?.[i] ?? i, 0, i * w, 0, w, h));
}

/** Генерирует все текстуры игры кодом. Вызывается один раз в BootScene. */
export function generateTextures(scene: Phaser.Scene): void {
  const heroFrames: PixelCanvas[] = [];
  const heroNames: string[] = [];
  for (const facing of HERO_FACINGS) {
    const dir: HeroDir = facing === 'left' || facing === 'right' ? 'side' : facing;
    for (let i = 0; i < HERO_FRAMES; i++) {
      const frame = drawHero(dir, i);
      heroFrames.push(facing === 'left' ? frame.flipped() : frame);
      heroNames.push(heroFrame(facing, i));
    }
  }
  addStrip(scene, TEX.hero, heroFrames, heroNames);

  addStrip(scene, TEX.tiles, drawTileset());
  addStrip(scene, TEX.shadow, [drawShadow()]);
  addStrip(scene, TEX.slash, [0, 1, 2].map(drawSlash));
  addStrip(scene, TEX.dust, [0, 1, 2].map(drawDust));
  addStrip(scene, TEX.icons, ICON_NAMES.map(drawIcon), [...ICON_NAMES]);

  // Проверка размеров, чтобы не разъехалась сетка
  if (HERO_SIZE !== TILE) throw new Error('Размер героя должен совпадать с тайлом');
}

/** Анимации героя: ходьба по 4 направлениям. */
export function createAnimations(scene: Phaser.Scene): void {
  for (const facing of HERO_FACINGS) {
    const key = `hero-walk-${facing}`;
    if (scene.anims.exists(key)) continue;
    scene.anims.create({
      key,
      frames: [0, 1, 2, 3].map((i) => ({ key: TEX.hero, frame: heroFrame(facing, i) })),
      frameRate: 8,
      repeat: -1,
    });
  }
  if (!scene.anims.exists('slash')) {
    scene.anims.create({
      key: 'slash',
      frames: [0, 1, 2].map((i) => ({ key: TEX.slash, frame: i })),
      frameRate: 24,
      hideOnComplete: true,
    });
  }
  if (!scene.anims.exists('dust')) {
    scene.anims.create({
      key: 'dust',
      frames: [0, 1, 2].map((i) => ({ key: TEX.dust, frame: i })),
      frameRate: 14,
      hideOnComplete: true,
    });
  }
}
