import { Rng } from '../world/rng';
import type { PaletteKey } from './palette';
import { PixelCanvas } from './PixelCanvas';

export const TILE = 16;

/** Индексы тайлов в тайлсете. Порядок важен: он совпадает с кадрами текстуры. */
export const TileId = {
  grass: 0,
  grass2: 1,
  grassFlowers: 2,
  dirt: 3,
  sand: 4,
  water: 5,
  stone: 6,
  tree: 7,
  rock: 8,
  bush: 9,
} as const;
export type TileIdValue = (typeof TileId)[keyof typeof TileId];
export const TILE_COUNT = 10;

/** Тайлы, через которые нельзя пройти. */
export const BLOCKING_TILES: readonly number[] = [TileId.water, TileId.tree, TileId.rock];

function speckle(p: PixelCanvas, rng: Rng, base: PaletteKey, specks: PaletteKey[], count: number): void {
  p.rect(0, 0, TILE, TILE, base);
  for (let i = 0; i < count; i++) p.set(rng.int(0, TILE - 1), rng.int(0, TILE - 1), rng.pick(specks));
}

function drawTile(id: number): PixelCanvas {
  const p = new PixelCanvas(TILE, TILE);
  // Фиксированный seed на тайл: тайлсет всегда одинаковый
  const rng = new Rng(1000 + id);
  switch (id) {
    case TileId.grass:
      speckle(p, rng, 'grass', ['grassDark', 'grassLight'], 14);
      break;
    case TileId.grass2:
      speckle(p, rng, 'grass', ['grassDark'], 10);
      for (let i = 0; i < 3; i++) {
        const x = rng.int(1, 14);
        const y = rng.int(2, 14);
        p.set(x, y, 'grassLight');
        p.set(x, y - 1, 'grassLight');
        p.set(x + 1, y, 'grassDark');
      }
      break;
    case TileId.grassFlowers:
      speckle(p, rng, 'grass', ['grassDark', 'grassLight'], 10);
      for (let i = 0; i < 4; i++) {
        const x = rng.int(1, 14);
        const y = rng.int(1, 14);
        const c = rng.pick<PaletteKey>(['flowerRed', 'flowerYellow', 'flowerBlue']);
        p.set(x, y, c);
        p.set(x, y + 1, 'grassDark');
      }
      break;
    case TileId.dirt:
      speckle(p, rng, 'dirt', ['dirtDark', 'sandDark'], 18);
      break;
    case TileId.sand:
      speckle(p, rng, 'sand', ['sandDark'], 16);
      break;
    case TileId.water:
      p.rect(0, 0, TILE, TILE, 'water');
      for (let i = 0; i < 4; i++) {
        const x = rng.int(0, 12);
        const y = rng.int(1, 14);
        p.rect(x, y, 3, 1, 'waterLight');
      }
      for (let i = 0; i < 6; i++) p.set(rng.int(0, 15), rng.int(0, 15), 'waterDeep');
      break;
    case TileId.stone:
      p.rect(0, 0, TILE, TILE, 'stone');
      p.rect(0, 7, TILE, 1, 'stoneDark');
      p.rect(0, 15, TILE, 1, 'stoneDark');
      p.rect(7, 0, 1, 7, 'stoneDark');
      p.rect(3, 8, 1, 7, 'stoneDark');
      p.rect(11, 8, 1, 7, 'stoneDark');
      p.rect(1, 1, 3, 1, 'stoneLight');
      p.rect(9, 9, 2, 1, 'stoneLight');
      break;
    case TileId.tree: {
      // Крона сверху: тень снизу-справа, блик сверху-слева
      p.circle(7.5, 7.5, 6.5, 'leafDark');
      p.circle(7, 7, 5.5, 'leaf');
      p.circle(5.5, 5.5, 2.5, 'leafLight');
      for (let i = 0; i < 6; i++) p.set(rng.int(3, 12), rng.int(3, 12), 'leafDark');
      p.outline();
      break;
    }
    case TileId.rock:
      p.circle(8, 9, 5, 'stoneDark');
      p.circle(7.5, 8.5, 4, 'stone');
      p.rect(5, 6, 3, 1, 'stoneLight');
      p.outline();
      break;
    case TileId.bush:
      p.circle(8, 9, 4.5, 'leafDark');
      p.circle(7.5, 8.5, 3.5, 'leafLight');
      p.set(6, 7, 'flowerRed');
      p.set(9, 10, 'flowerRed');
      p.outline();
      break;
  }
  return p;
}

/** Все тайлы в одну полоску. */
export function drawTileset(): PixelCanvas[] {
  return Array.from({ length: TILE_COUNT }, (_, id) => drawTile(id));
}
