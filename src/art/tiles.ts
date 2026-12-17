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
  // Земля построек и подземелий
  road: 26,
  plank: 27,
  cobble: 28,
  bridge: 29,
  dungeonFloor: 30,
  dungeonFloor2: 31,
  void: 32,
  // Объекты построек
  wall: 33,
  wallWindow: 34,
  door: 35,
  roof: 36,
  roofEdge: 37,
  fence: 38,
  well: 39,
  stall: 40,
  tent: 41,
  ruinWall: 42,
  pillar: 43,
  towerWall: 44,
  /** Вход в подземелье (проходим, действие — спуститься). */
  entrance: 45,
  /** Лестница наверх в подземелье (проходима, действие — выйти). */
  stairsUp: 46,
  dungeonWall: 47,
  crate: 48,
  barrel: 49,
  shrine: 50,
  /** Основание Монолита (непроходимо, сам Монолит — спрайт). */
  monolithBase: 51,
} as const;
export type TileIdValue = (typeof TileId)[keyof typeof TileId];
export const TILE_COUNT = 52;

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
  TileId.bush,
  TileId.deadBush,
  TileId.void,
  TileId.wall,
  TileId.wallWindow,
  TileId.door,
  TileId.roof,
  TileId.roofEdge,
  TileId.fence,
  TileId.well,
  TileId.stall,
  TileId.tent,
  TileId.ruinWall,
  TileId.pillar,
  TileId.towerWall,
  TileId.dungeonWall,
  TileId.crate,
  TileId.barrel,
  TileId.shrine,
  TileId.monolithBase,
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
  [TileId.road]: 'road',
  [TileId.plank]: 'wood',
  [TileId.cobble]: 'stone',
  [TileId.bridge]: 'wood',
  [TileId.dungeonFloor]: 'dungeonFloor',
  [TileId.dungeonFloor2]: 'dungeonFloor',
  [TileId.void]: 'void',
  [TileId.wall]: 'mapVillage',
  [TileId.wallWindow]: 'mapVillage',
  [TileId.door]: 'mapVillage',
  [TileId.roof]: 'mapVillage',
  [TileId.roofEdge]: 'mapVillage',
  [TileId.fence]: 'woodDark',
  [TileId.well]: 'stoneDark',
  [TileId.stall]: 'mapVillage',
  [TileId.tent]: 'mapSite',
  [TileId.ruinWall]: 'mapSite',
  [TileId.pillar]: 'mapSite',
  [TileId.towerWall]: 'mapSite',
  [TileId.entrance]: 'mapSite',
  [TileId.stairsUp]: 'mapPlayer',
  [TileId.dungeonWall]: 'dungeonWallLight',
  [TileId.crate]: 'wood',
  [TileId.barrel]: 'wood',
  [TileId.shrine]: 'mapSite',
  [TileId.monolithBase]: 'nullMid',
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

/** Рисунок тайла; variant > 0 — тот же тайл с другим разбросом деталей. */
export function drawTile(id: number, variant = 0): PixelCanvas {
  const p = new PixelCanvas(TILE, TILE);
  // Фиксированный seed на тайл: тайлсет всегда одинаковый
  const rng = new Rng(1000 + id + variant * 7919);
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
    case TileId.road:
      speckle(p, rng, 'road', ['roadDark', 'dirt', 'sandDark'], 20);
      break;
    case TileId.plank:
      p.rect(0, 0, TILE, TILE, 'wood');
      for (let y = 3; y < TILE; y += 4) p.rect(0, y, TILE, 1, 'woodDark');
      for (let i = 0; i < 4; i++) p.set(rng.int(0, 15), rng.int(0, 15), 'woodLight');
      break;
    case TileId.cobble:
      p.rect(0, 0, TILE, TILE, 'stoneDark');
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) {
          const ox = (y % 2) * 2;
          p.rect((x * 4 + ox) % TILE, y * 4, 3, 3, rng.next() < 0.5 ? 'stone' : 'stoneLight');
        }
      break;
    case TileId.bridge:
      waves(p, rng, 'water', 'waterLight', 'waterDeep');
      p.rect(0, 1, TILE, 14, 'wood');
      for (let x = 3; x < TILE; x += 4) p.rect(x, 1, 1, 14, 'woodDark');
      p.rect(0, 1, TILE, 1, 'woodLight');
      p.rect(0, 14, TILE, 1, 'woodDark');
      break;
    case TileId.dungeonFloor:
      speckle(p, rng, 'dungeonFloor', ['dungeonFloorDark', 'stoneDark'], 18);
      break;
    case TileId.dungeonFloor2:
      p.rect(0, 0, TILE, TILE, 'dungeonFloor');
      p.rect(0, 7, TILE, 1, 'dungeonFloorDark');
      p.rect(0, 15, TILE, 1, 'dungeonFloorDark');
      p.rect(5, 0, 1, 7, 'dungeonFloorDark');
      p.rect(11, 8, 1, 7, 'dungeonFloorDark');
      break;
    case TileId.void:
      p.rect(0, 0, TILE, TILE, 'void');
      break;
    case TileId.wall:
    case TileId.wallWindow:
    case TileId.door:
      // Стена дома: штукатурка, балка сверху и снизу
      p.rect(0, 0, TILE, TILE, 'plaster');
      p.rect(0, 0, TILE, 2, 'woodDark');
      p.rect(0, 14, TILE, 2, 'woodDark');
      p.rect(0, 2, 1, 12, 'plasterShade');
      p.rect(15, 2, 1, 12, 'woodDark');
      if (id === TileId.wallWindow) {
        p.rect(4, 4, 8, 6, 'woodDark');
        p.rect(5, 5, 6, 4, 'waterDeep');
        p.rect(5, 5, 2, 1, 'waterLight');
        p.rect(8, 5, 1, 4, 'woodDark');
      }
      if (id === TileId.door) {
        p.rect(4, 3, 8, 13, 'woodDark');
        p.rect(5, 4, 6, 12, 'wood');
        p.rect(8, 4, 1, 12, 'woodDark');
        p.set(10, 10, 'gold');
      }
      break;
    case TileId.roof:
      p.rect(0, 0, TILE, TILE, 'roof');
      for (let y = 1; y < TILE; y += 4) p.rect(0, y, TILE, 1, 'roofDark');
      for (let y = 3; y < TILE; y += 4)
        for (let x = (y >> 2) % 2 ? 0 : 3; x < TILE; x += 6) p.rect(x, y - 2, 1, 2, 'roofDark');
      p.rect(0, 0, TILE, 1, 'roofLight');
      break;
    case TileId.roofEdge:
      p.rect(0, 0, TILE, TILE, 'roof');
      for (let y = 1; y < 10; y += 4) p.rect(0, y, TILE, 1, 'roofDark');
      p.rect(0, 10, TILE, 3, 'roofDark');
      p.rect(0, 13, TILE, 3, 'outline');
      break;
    case TileId.fence:
      p.rect(0, 6, TILE, 2, 'wood');
      p.rect(0, 10, TILE, 2, 'wood');
      p.rect(2, 4, 2, 10, 'woodDark');
      p.rect(12, 4, 2, 10, 'woodDark');
      p.outline();
      break;
    case TileId.well:
      p.circle(8, 9, 6, 'stoneDark');
      p.circle(8, 9, 5, 'stone');
      p.circle(8, 9, 3, 'waterDeep');
      p.rect(2, 2, 12, 2, 'woodDark');
      p.rect(3, 2, 1, 6, 'wood');
      p.rect(12, 2, 1, 6, 'wood');
      p.outline();
      break;
    case TileId.stall:
      p.rect(1, 1, 14, 6, 'flowerRed');
      for (let x = 1; x < 15; x += 4) p.rect(x, 1, 2, 6, 'apron');
      p.rect(1, 7, 14, 1, 'roofDark');
      p.rect(2, 9, 12, 5, 'wood');
      p.rect(2, 9, 12, 1, 'woodLight');
      p.set(5, 11, 'flowerYellow');
      p.set(8, 11, 'meat');
      p.set(11, 11, 'herb');
      p.outline();
      break;
    case TileId.tent:
      for (let y = 0; y < 12; y++) {
        const w = 2 + y;
        p.rect(8 - (w >> 1), 2 + y, w, 1, y % 3 === 0 ? 'tentDark' : 'tent');
      }
      p.rect(7, 8, 2, 6, 'outline');
      p.outline();
      break;
    case TileId.ruinWall:
      p.rect(0, 3, TILE, 12, 'stoneDark');
      for (let y = 4; y < 15; y += 4)
        for (let x = (y >> 2) % 2 ? 0 : 4; x < TILE; x += 8) p.rect(x, y, 7, 3, 'stone');
      p.rect(rng.int(2, 10), 3, 4, 2, 'leaf');
      p.rect(0, 2, rng.int(5, 11), 1, 'stoneLight');
      p.outline();
      break;
    case TileId.pillar:
      p.rect(4, 2, 8, 13, 'stone');
      p.rect(4, 2, 2, 13, 'stoneLight');
      p.rect(10, 2, 2, 13, 'stoneDark');
      p.rect(3, 1, 10, 2, 'stoneLight');
      p.rect(3, 13, 10, 2, 'stoneDark');
      p.outline();
      break;
    case TileId.towerWall:
      p.rect(0, 0, TILE, TILE, 'stoneDark');
      for (let y = 0; y < TILE; y += 4)
        for (let x = (y >> 2) % 2 ? 0 : 4; x < TILE; x += 8) p.rect(x, y, 7, 3, 'stone');
      p.rect(0, 0, TILE, 1, 'stoneLight');
      break;
    case TileId.entrance:
      // Проём в скале со ступенями вниз
      p.rect(0, 0, TILE, TILE, 'rockGroundDark');
      p.rect(2, 2, 12, 14, 'stoneDark');
      p.rect(3, 3, 10, 13, 'void');
      for (let y = 7; y < 16; y += 3) p.rect(4, y, 8, 1, 'dungeonWall');
      p.rect(1, 1, 14, 2, 'stoneLight');
      break;
    case TileId.stairsUp:
      p.rect(0, 0, TILE, TILE, 'dungeonFloor');
      for (let i = 0; i < 5; i++) p.rect(2, 2 + i * 3, 12, 2, i < 2 ? 'dungeonWallLight' : 'dungeonWall');
      p.rect(2, 0, 12, 2, 'mapPlayer');
      break;
    case TileId.dungeonWall:
      p.rect(0, 0, TILE, TILE, 'dungeonWallDark');
      for (let y = 0; y < 10; y += 4)
        for (let x = (y >> 2) % 2 ? 0 : 4; x < TILE; x += 8) p.rect(x, y, 7, 3, 'dungeonWall');
      p.rect(0, 0, TILE, 1, 'dungeonWallLight');
      p.rect(0, 12, TILE, 4, 'outline');
      break;
    case TileId.crate:
      p.rect(2, 3, 12, 12, 'wood');
      p.rect(2, 3, 12, 2, 'woodLight');
      p.rect(2, 8, 12, 1, 'woodDark');
      p.rect(7, 5, 2, 10, 'woodDark');
      p.outline();
      break;
    case TileId.barrel:
      p.circle(8, 9, 5.5, 'woodDark');
      p.circle(8, 9, 4.5, 'wood');
      p.rect(3, 6, 10, 1, 'metalDark');
      p.rect(3, 11, 10, 1, 'metalDark');
      p.outline();
      break;
    case TileId.shrine:
      // Каменная стела со светящимся знаком
      p.rect(3, 12, 10, 3, 'stoneDark');
      p.rect(5, 2, 6, 11, 'stone');
      p.rect(5, 2, 2, 11, 'stoneLight');
      p.rect(7, 5, 2, 4, 'flowerBlue');
      p.set(7, 4, 'snow');
      p.outline();
      break;
    case TileId.monolithBase:
      p.rect(0, 9, 16, 7, 'nullDark');
      p.rect(0, 9, 16, 1, 'nullMid');
      p.rect(3, 12, 2, 1, 'nullGlow');
      p.rect(11, 11, 2, 1, 'nullGlow');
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
