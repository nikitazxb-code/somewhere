import { Rng } from '../world/rng';
import type { PaletteKey } from './palette';
import { PixelCanvas } from './PixelCanvas';

export const TILE = 16;

/** Индексы тайлов в тайлсете. Порядок совпадает с кадрами текстуры. */
export const TileId = {
  // Земля
  grass: 0,
  grass2: 1,
  grassFlowers: 2,
  dirt: 3,
  sand: 4,
  water: 5,
  stone: 6,
  deepWater: 7,
  ford: 8,
  forestFloor: 9,
  swampGround: 10,
  bogWater: 11,
  wasteGround: 12,
  wasteCracked: 13,
  rockGround: 14,
  snow: 15,
  hillGrass: 16,
  // Объекты
  tree: 17,
  pine: 18,
  deadTree: 19,
  rock: 20,
  bush: 21,
  reeds: 22,
  deadBush: 23,
  boulder: 24,
  snowPine: 25,
} as const;
export type TileIdValue = (typeof TileId)[keyof typeof TileId];
export const TILE_COUNT = 26;

/** Тайлы, через которые нельзя пройти. */
export const BLOCKING_TILES: readonly number[] = [
  TileId.water,
  TileId.deepWater,
  TileId.bogWater,
  TileId.tree,
  TileId.pine,
  TileId.deadTree,
  TileId.rock,
  TileId.boulder,
  TileId.snowPine,
];

const BLOCKING_SET = new Uint8Array(256);
for (const t of BLOCKING_TILES) BLOCKING_SET[t] = 1;

export function isBlockingTile(id: number): boolean {
  return BLOCKING_SET[id] === 1;
}

/** Цвет тайла на мини-карте. */
export const MINIMAP_COLOR: Record<number, PaletteKey> = {
  [TileId.grass]: 'grass',
  [TileId.grass2]: 'grass',
  [TileId.grassFlowers]: 'grass',
  [TileId.dirt]: 'dirt',
  [TileId.sand]: 'sand',
  [TileId.water]: 'water',
  [TileId.stone]: 'stone',
  [TileId.deepWater]: 'waterDeep',
  [TileId.ford]: 'ford',
  [TileId.forestFloor]: 'forestFloor',
  [TileId.swampGround]: 'mud',
  [TileId.bogWater]: 'bog',
  [TileId.wasteGround]: 'waste',
  [TileId.wasteCracked]: 'waste',
  [TileId.rockGround]: 'rockGround',
  [TileId.snow]: 'snow',
  [TileId.hillGrass]: 'hillGrass',
  [TileId.tree]: 'leafDark',
  [TileId.pine]: 'pineDark',
  [TileId.deadTree]: 'deadWoodDark',
  [TileId.rock]: 'stoneDark',
  [TileId.boulder]: 'stoneDark',
  [TileId.snowPine]: 'pineDark',
};

function speckle(p: PixelCanvas, rng: Rng, base: PaletteKey, specks: PaletteKey[], count: number): void {
  p.rect(0, 0, TILE, TILE, base);
  for (let i = 0; i < count; i++) p.set(rng.int(0, TILE - 1), rng.int(0, TILE - 1), rng.pick(specks));
}

function waves(p: PixelCanvas, rng: Rng, base: PaletteKey, light: PaletteKey, dark: PaletteKey): void {
  p.rect(0, 0, TILE, TILE, base);
  for (let i = 0; i < 4; i++) p.rect(rng.int(0, 12), rng.int(1, 14), 3, 1, light);
  for (let i = 0; i < 6; i++) p.set(rng.int(0, 15), rng.int(0, 15), dark);
}

/** Ель сверху: ярусы треугольником. */
function drawPine(p: PixelCanvas, snowy: boolean): void {
  for (let r = 0; r < 3; r++) {
    const w = 13 - r * 4;
    const y = 12 - r * 4;
    for (let j = 0; j < 5; j++) {
      const rowW = Math.max(1, Math.round((w * (j + 1)) / 5));
      p.rect(8 - Math.ceil(rowW / 2), y - 4 + j, rowW, 1, j === 4 ? 'pineDark' : 'pine');
    }
  }
  p.set(7, 1, 'pineLight');
  p.rect(6, 5, 2, 1, 'pineLight');
  if (snowy) {
    p.rect(6, 1, 3, 1, 'snow');
    p.rect(5, 5, 3, 1, 'snow');
    p.rect(4, 9, 4, 1, 'snow');
  }
  p.rect(7, 13, 2, 2, 'bark');
  p.outline();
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
        p.set(x, y, rng.pick<PaletteKey>(['flowerRed', 'flowerYellow', 'flowerBlue']));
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
      waves(p, rng, 'water', 'waterLight', 'waterDeep');
      break;
    case TileId.deepWater:
      waves(p, rng, 'waterDeep', 'water', 'waterDeep');
      break;
    case TileId.ford:
      waves(p, rng, 'ford', 'waterLight', 'sandDark');
      for (let i = 0; i < 4; i++) p.rect(rng.int(1, 13), rng.int(1, 14), 2, 1, 'stoneLight');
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
    case TileId.forestFloor:
      speckle(p, rng, 'forestFloor', ['forestFloorDark', 'grassDark', 'bark'], 22);
      break;
    case TileId.swampGround:
      speckle(p, rng, 'mud', ['mudDark', 'bog', 'grassDark'], 24);
      break;
    case TileId.bogWater:
      waves(p, rng, 'bog', 'bogLight', 'mudDark');
      p.circle(rng.int(3, 12), rng.int(3, 12), 1.5, 'grassDark');
      break;
    case TileId.wasteGround:
      speckle(p, rng, 'waste', ['wasteDark', 'wasteLight'], 16);
      break;
    case TileId.wasteCracked:
      speckle(p, rng, 'waste', ['wasteLight'], 8);
      for (let i = 0, x = 2, y = 3; i < 9; i++) {
        p.set(x, y, 'wasteDark');
        x += rng.int(0, 1);
        y += rng.int(0, 1) || (x > 12 ? 1 : 0);
      }
      p.rect(9, 10, 4, 1, 'wasteDark');
      break;
    case TileId.rockGround:
      speckle(p, rng, 'rockGround', ['rockGroundDark', 'stone'], 22);
      break;
    case TileId.snow:
      speckle(p, rng, 'snow', ['snowShade'], 12);
      break;
    case TileId.hillGrass:
      speckle(p, rng, 'hillGrass', ['hillGrassDark', 'grassLight'], 16);
      break;
    case TileId.tree:
      // Крона сверху: тень снизу-справа, блик сверху-слева
      p.circle(7.5, 7.5, 6.5, 'leafDark');
      p.circle(7, 7, 5.5, 'leaf');
      p.circle(5.5, 5.5, 2.5, 'leafLight');
      for (let i = 0; i < 6; i++) p.set(rng.int(3, 12), rng.int(3, 12), 'leafDark');
      p.outline();
      break;
    case TileId.pine:
      drawPine(p, false);
      break;
    case TileId.snowPine:
      drawPine(p, true);
      break;
    case TileId.deadTree:
      p.rect(7, 3, 2, 11, 'deadWood');
      p.rect(8, 3, 1, 11, 'deadWoodDark');
      p.rect(3, 5, 4, 1, 'deadWood');
      p.rect(3, 3, 1, 2, 'deadWood');
      p.rect(9, 7, 4, 1, 'deadWood');
      p.rect(12, 5, 1, 2, 'deadWood');
      p.outline();
      break;
    case TileId.rock:
      p.circle(8, 9, 5, 'stoneDark');
      p.circle(7.5, 8.5, 4, 'stone');
      p.rect(5, 6, 3, 1, 'stoneLight');
      p.outline();
      break;
    case TileId.boulder:
      p.circle(8, 8.5, 6.5, 'stoneDark');
      p.circle(7.5, 8, 5.5, 'stone');
      p.circle(6, 6, 2, 'stoneLight');
      p.rect(9, 9, 3, 1, 'stoneDark');
      p.outline();
      break;
    case TileId.bush:
      p.circle(8, 9, 4.5, 'leafDark');
      p.circle(7.5, 8.5, 3.5, 'leafLight');
      p.set(6, 7, 'flowerRed');
      p.set(9, 10, 'flowerRed');
      p.outline();
      break;
    case TileId.reeds:
      for (let i = 0; i < 6; i++) {
        const x = 3 + i * 2;
        const h = rng.int(5, 9);
        p.rect(x, 14 - h, 1, h, i % 2 ? 'reed' : 'reedDark');
        p.set(x, 13 - h, 'deadWoodDark');
      }
      break;
    case TileId.deadBush:
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI - Math.PI;
        for (let r = 1; r < 5; r++)
          p.set(Math.round(8 + Math.cos(a) * r), Math.round(11 + Math.sin(a) * r), 'deadWood');
      }
      p.outline();
      break;
  }
  return p;
}

/** Все тайлы в одну полоску. */
export function drawTileset(): PixelCanvas[] {
  return Array.from({ length: TILE_COUNT }, (_, id) => drawTile(id));
}
