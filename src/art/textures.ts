import Phaser from 'phaser';
import { PALETTE } from './palette';
import { GAME_DATA } from '../data/gameData';
import {
  drawArrow,
  drawCampfire,
  drawChest,
  CRITTER_FRAMES,
  drawCritter,
  drawDig,
  drawFrost,
  drawMonolith,
  drawDust,
  drawFireball,
  drawPuff,
  drawShadow,
  drawSlash,
  drawSpit,
} from './effects';
import { drawCoin, drawItemIcon } from './items';
import { drawMob, MOB_FRAMES } from './mobs';
import { drawHero, HERO_FRAMES, HERO_SIZE, type HeroDir } from './hero';
import { drawIcon, ICON_NAMES } from './icons';
import type { PixelCanvas } from './PixelCanvas';
import { drawTileset, TILE } from './tiles';
import { drawEdgeTiles, drawTileExtras } from './terrain';

export const TEX = {
  hero: 'hero',
  tiles: 'tiles',
  shadow: 'shadow',
  slash: 'slash',
  dust: 'dust',
  icons: 'icons',
  items: 'items',
  coin: 'coin',
  arrow: 'arrow',
  fireball: 'fireball',
  spit: 'spit',
  frost: 'frost',
  dig: 'dig',
  critter: 'critter',
  campfire: 'campfire',
  puff: 'puff',
  chest: 'chest',
  monolith: 'monolith',
  nightLight: 'nightLight',
  edges: 'edges',
} as const;

/** Текстура жителя по id. */
export function npcTex(id: string): string {
  return `npc-${id}`;
}

/** Текстура моба по id. */
export function mobTex(id: string): string {
  return `mob-${id}`;
}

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

  addStrip(scene, TEX.tiles, [...drawTileset(), ...drawTileExtras()]);
  addStrip(scene, TEX.edges, drawEdgeTiles());
  addStrip(scene, TEX.shadow, [drawShadow()]);
  addStrip(scene, TEX.slash, [0, 1, 2].map(drawSlash));
  addStrip(scene, TEX.dust, [0, 1, 2].map(drawDust));
  addStrip(scene, TEX.icons, ICON_NAMES.map(drawIcon), [...ICON_NAMES]);

  const items = [...GAME_DATA.items.values()];
  addStrip(
    scene,
    TEX.items,
    items.map((it) => drawItemIcon(it.icon.shape, it.icon.colors)),
    items.map((it) => it.id),
  );
  addStrip(scene, TEX.coin, [drawCoin()]);
  for (const m of GAME_DATA.mobs.values())
    addStrip(
      scene,
      mobTex(m.id),
      Array.from({ length: MOB_FRAMES }, (_, i) => drawMob(m.sprite, i)),
    );
  for (const n of GAME_DATA.npcs.values())
    addStrip(
      scene,
      npcTex(n.id),
      [0, 1].map((i) => drawMob(n.sprite, i)),
    );
  addStrip(scene, TEX.chest, [drawChest(false), drawChest(true)]);
  addStrip(scene, TEX.monolith, [drawMonolith(false), drawMonolith(true)]);
  addNightLight(scene);
  addStrip(scene, TEX.arrow, [drawArrow()]);
  addStrip(scene, TEX.fireball, [0, 1].map(drawFireball));
  addStrip(scene, TEX.spit, [drawSpit()]);
  addStrip(scene, TEX.frost, [drawFrost()]);
  addStrip(scene, TEX.dig, [drawDig(false), drawDig(true)]);
  addStrip(
    scene,
    TEX.critter,
    Array.from({ length: CRITTER_FRAMES }, (_, i) => drawCritter(i)),
  );
  addStrip(scene, TEX.campfire, [0, 1, 2].map(drawCampfire));
  addStrip(scene, TEX.puff, [0, 1, 2, 3].map(drawPuff));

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
  const loop = (key: string, tex: string, frames: number[], frameRate: number, repeat = -1) => {
    if (scene.anims.exists(key)) return;
    scene.anims.create({ key, frames: frames.map((frame) => ({ key: tex, frame })), frameRate, repeat });
  };
  for (const m of GAME_DATA.mobs.values())
    loop(`${mobTex(m.id)}-walk`, mobTex(m.id), [0, 1], m.sprite.shape === 'bat' ? 10 : 6);
  for (const n of GAME_DATA.npcs.values()) loop(`${npcTex(n.id)}-walk`, npcTex(n.id), [0, 1], 5);
  loop('fireball', TEX.fireball, [0, 1], 10);
  loop('campfire', TEX.campfire, [0, 1, 2], 7);
  if (!scene.anims.exists('puff'))
    scene.anims.create({
      key: 'puff',
      frames: [0, 1, 2, 3].map((frame) => ({ key: TEX.puff, frame })),
      frameRate: 14,
      hideOnComplete: true,
    });
}

/** Пятно света ночью: прозрачный центр, к краям — цвет ночи. Ступенчатый, как пиксель-арт. */
function addNightLight(scene: Phaser.Scene): void {
  const SIZE = 64;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const c = PALETTE.night;
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const d = Math.hypot(x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2) / (SIZE / 2);
      // 6 ступеней прозрачности от центра к краю
      const a = Math.min(1, Math.max(0, Math.floor(((d - 0.35) / 0.65) * 6) / 5));
      const k = (y * SIZE + x) * 4;
      img.data[k] = r;
      img.data[k + 1] = g;
      img.data[k + 2] = b;
      img.data[k + 3] = Math.round(a * 255);
    }
  ctx.putImageData(img, 0, 0);
  if (scene.textures.exists(TEX.nightLight)) scene.textures.remove(TEX.nightLight);
  scene.textures.addCanvas(TEX.nightLight, canvas);
}
