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
  // Места и декор
  crops: 52,
  haystack: 53,
  scarecrow: 54,
  grave: 55,
  cryptDoor: 56,
  menhir: 57,
  altar: 58,
  hull: 59,
  mast: 60,
  cauldron: 61,
  web: 62,
  bones: 63,
  rails: 64,
  /** Собираемое: рудная жила, ягодный куст, травы, грибы, кристалл. */
  oreVein: 65,
  berryBush: 66,
  herbPlant: 67,
  mushrooms: 68,
  stump: 69,
  fallenLog: 70,
  lily: 71,
  crystal: 72,
  signpost: 73,
  lamppost: 74,
  flowerbed: 75,
  statue: 76,
  iceRock: 77,
  cart: 78,
  woodpile: 79,
  hideRack: 80,
  mineEntrance: 81,
  cactus: 82,
  // Убранство подземелий
  /** Стена подземелья с факелом (непроходима). */
  wallTorch: 83,
  puddle: 84,
  rubble: 85,
  /** Ковровая дорожка храма. */
  rug: 86,
  // Мелочи на поверхности
  wildflowers: 87,
  tallGrass: 88,
  shells: 89,
  snowdrift: 90,
  /** Рёбра древнего зверя в пустоши (непроходимы). */
  ribcage: 91,
  /** Пирамидка из камней в горах (непроходима). */
  cairn: 92,
  /** Муравейник в лесу (непроходим). */
  anthill: 93,
} as const;
export type TileIdValue = (typeof TileId)[keyof typeof TileId];
export const TILE_COUNT = 94;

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
  TileId.haystack,
  TileId.scarecrow,
  TileId.grave,
  TileId.cryptDoor,
  TileId.menhir,
  TileId.altar,
  TileId.hull,
  TileId.mast,
  TileId.cauldron,
  TileId.oreVein,
  TileId.berryBush,
  TileId.stump,
  TileId.fallenLog,
  TileId.crystal,
  TileId.signpost,
  TileId.lamppost,
  TileId.statue,
  TileId.iceRock,
  TileId.cart,
  TileId.woodpile,
  TileId.hideRack,
  TileId.mineEntrance,
  TileId.cactus,
  TileId.wallTorch,
  TileId.ribcage,
  TileId.cairn,
  TileId.anthill,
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
  [TileId.crops]: 'crop',
  [TileId.haystack]: 'crop',
  [TileId.scarecrow]: 'wood',
  [TileId.grave]: 'stoneDark',
  [TileId.cryptDoor]: 'mapSite',
  [TileId.menhir]: 'stoneDark',
  [TileId.altar]: 'mapSite',
  [TileId.hull]: 'woodDark',
  [TileId.mast]: 'woodDark',
  [TileId.cauldron]: 'mapSite',
  [TileId.web]: 'stoneLight',
  [TileId.bones]: 'bone',
  [TileId.rails]: 'woodDark',
  [TileId.oreVein]: 'ore',
  [TileId.berryBush]: 'leafDark',
  [TileId.herbPlant]: 'herb',
  [TileId.mushrooms]: 'flowerRed',
  [TileId.stump]: 'bark',
  [TileId.fallenLog]: 'bark',
  [TileId.lily]: 'leafLight',
  [TileId.crystal]: 'crystal',
  [TileId.signpost]: 'wood',
  [TileId.lamppost]: 'metalDark',
  [TileId.flowerbed]: 'flowerRed',
  [TileId.statue]: 'stoneLight',
  [TileId.iceRock]: 'ice',
  [TileId.cart]: 'wood',
  [TileId.woodpile]: 'wood',
  [TileId.hideRack]: 'leather',
  [TileId.mineEntrance]: 'mapSite',
  [TileId.cactus]: 'leaf',
  [TileId.wallTorch]: 'fire',
  [TileId.puddle]: 'waterDeep',
  [TileId.rubble]: 'dungeonWall',
  [TileId.rug]: 'roofDark',
  [TileId.wildflowers]: 'flowerYellow',
  [TileId.tallGrass]: 'grassDark',
  [TileId.shells]: 'sand',
  [TileId.snowdrift]: 'snow',
  [TileId.ribcage]: 'bone',
  [TileId.cairn]: 'stone',
  [TileId.anthill]: 'dirt',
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
    case TileId.wallTorch:
      // Та же стена, что dungeonWall, и факел на кронштейне
      p.rect(0, 0, TILE, TILE, 'dungeonWallDark');
      for (let y = 0; y < 10; y += 4)
        for (let x = (y >> 2) % 2 ? 0 : 4; x < TILE; x += 8) p.rect(x, y, 7, 3, 'dungeonWall');
      p.rect(0, 0, TILE, 1, 'dungeonWallLight');
      p.rect(0, 12, TILE, 4, 'outline');
      p.rect(7, 6, 2, 6, 'woodDark');
      p.rect(6, 10, 4, 1, 'metalDark');
      p.rect(6, 3, 4, 3, 'fire');
      p.rect(7, 2, 2, 3, 'fireLight');
      p.set(7, 1, 'fireLight');
      break;
    case TileId.puddle:
      p.ellipse(8, 9, 6, 3.5, 'waterDeep');
      p.ellipse(7, 8.5, 4, 2, 'water');
      p.rect(5, 8, 3, 1, 'waterLight');
      break;
    case TileId.rubble:
      for (let i = 0; i < 6; i++) {
        const x = rng.int(2, 12);
        const y = rng.int(4, 12);
        p.rect(x, y, rng.int(1, 3), rng.int(1, 2), i % 2 ? 'dungeonWall' : 'dungeonWallLight');
      }
      p.outline('dungeonWallDark');
      break;
    case TileId.rug:
      p.rect(2, 0, 12, TILE, 'roofDark');
      p.rect(3, 0, 10, TILE, 'roof');
      p.rect(3, 0, 1, TILE, 'gold');
      p.rect(12, 0, 1, TILE, 'gold');
      for (let y = 2; y < TILE; y += 8) {
        p.rect(7, y, 2, 4, 'goldDark');
        p.rect(6, y + 1, 4, 2, 'goldDark');
      }
      break;
    case TileId.wildflowers: {
      const colors = ['flowerYellow', 'flowerRed', 'flowerBlue', 'white'] as const;
      for (let i = 0; i < 7; i++) {
        const x = rng.int(2, 13);
        const y = rng.int(4, 13);
        p.set(x, y + 1, 'leafDark');
        p.set(x, y, colors[rng.int(0, colors.length - 1)] ?? 'flowerYellow');
      }
      break;
    }
    case TileId.tallGrass:
      for (let i = 0; i < 9; i++) {
        const x = 1 + rng.int(0, 13);
        const h = rng.int(3, 7);
        p.rect(x, 14 - h, 1, h, i % 3 ? 'grassDark' : 'grassLight');
        if (rng.next() < 0.4) p.set(x + 1, 14 - h, 'grassDark');
      }
      break;
    case TileId.shells:
      // Гребешок, улитка и обломок
      p.ellipse(5, 9, 3, 2.5, 'shellPink');
      p.line(5, 7, 5, 11, 'white');
      p.line(3, 8, 4, 11, 'white');
      p.line(7, 8, 6, 11, 'white');
      p.circle(11.5, 5.5, 2, 'white');
      p.set(11, 5, 'sandDark');
      p.set(12, 6, 'shellPink');
      p.rect(9, 12, 3, 2, 'shellPink');
      p.set(9, 12, 'white');
      p.outline('sandDark');
      break;
    case TileId.snowdrift:
      p.ellipse(8, 11, 7, 3, 'snowShade');
      p.ellipse(7, 10, 6, 2.5, 'snow');
      p.rect(4, 9, 4, 1, 'white');
      break;
    case TileId.ribcage:
      p.rect(2, 12, 12, 1, 'boneDark');
      for (let x = 3; x <= 12; x += 3) {
        p.line(x, 12, x + 1, 4, 'bone');
        p.set(x + 2, 3, 'bone');
      }
      p.circle(14, 10, 1.5, 'bone');
      p.outline();
      break;
    case TileId.cairn:
      p.ellipse(8, 13, 5, 2, 'stoneDark');
      p.ellipse(8, 12, 5, 2, 'stone');
      p.ellipse(8, 9, 4, 1.8, 'stoneLight');
      p.ellipse(8, 6.5, 3, 1.5, 'stone');
      p.ellipse(8, 4, 2, 1.2, 'stoneLight');
      p.outline();
      break;
    case TileId.anthill:
      p.ellipse(8, 11, 6, 4, 'dirt');
      p.ellipse(8, 9, 4, 3, 'dirtDark');
      p.ellipse(7.5, 8.5, 2.5, 2, 'dirt');
      p.set(8, 7, 'outline');
      for (let i = 0; i < 4; i++) p.set(rng.int(2, 13), rng.int(10, 14), 'outline');
      p.outline();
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
    case TileId.crops:
      // Грядка колосьев: ряды стеблей
      for (let x = 1; x < TILE; x += 3)
        for (let y = 2; y < TILE; y += 5) {
          p.rect(x, y, 1, 3, 'cropDark');
          p.rect(x, y - 1, 2, 2, 'crop');
        }
      break;
    case TileId.haystack:
      p.ellipse(8, 10, 6.5, 4.5, 'cropDark');
      p.ellipse(8, 8.5, 5.5, 5, 'crop');
      for (let i = 0; i < 5; i++) p.rect(rng.int(4, 10), rng.int(5, 11), 2, 1, 'cropDark');
      p.outline();
      break;
    case TileId.scarecrow:
      p.rect(7, 4, 2, 11, 'woodDark');
      p.rect(2, 6, 12, 2, 'wood');
      p.rect(5, 7, 6, 5, 'cloth');
      p.rect(5, 11, 6, 1, 'clothDark');
      p.circle(8, 3.5, 2.5, 'crop');
      p.rect(5, 1, 6, 1, 'leather');
      p.set(7, 3, 'outline');
      p.set(9, 3, 'outline');
      p.outline();
      break;
    case TileId.grave:
      p.rect(4, 3, 8, 10, 'stone');
      p.rect(5, 2, 6, 1, 'stone');
      p.rect(4, 3, 2, 10, 'stoneLight');
      p.rect(10, 3, 2, 10, 'stoneDark');
      p.rect(7, 5, 2, 5, 'stoneDark');
      p.rect(6, 6, 4, 1, 'stoneDark');
      p.rect(3, 13, 10, 2, 'dirtDark');
      if (rng.next() < 0.7) p.rect(rng.int(4, 9), 3, 3, 1, 'leaf');
      p.outline();
      break;
    case TileId.cryptDoor:
      p.rect(0, 0, TILE, TILE, 'stoneDark');
      for (let y = 0; y < TILE; y += 4)
        for (let x = (y >> 2) % 2 ? 0 : 4; x < TILE; x += 8) p.rect(x, y, 7, 3, 'stone');
      p.rect(4, 4, 8, 12, 'outline');
      p.rect(5, 5, 6, 11, 'void');
      p.rect(3, 3, 10, 1, 'stoneLight');
      p.set(7, 8, 'ghost');
      p.set(9, 8, 'ghost');
      break;
    case TileId.menhir:
      p.ellipse(8, 14, 5, 1.5, 'stoneDark');
      p.rect(5, 1, 6, 14, 'stone');
      p.rect(6, 0, 4, 1, 'stone');
      p.rect(5, 1, 2, 14, 'stoneLight');
      p.rect(9, 1, 2, 14, 'stoneDark');
      p.rect(7, 4, 2, 1, 'crystal');
      p.rect(7, 7, 1, 3, 'crystal');
      p.rect(8, 11, 1, 1, 'crystal');
      p.outline();
      break;
    case TileId.altar:
      p.rect(1, 6, 14, 9, 'stoneDark');
      p.rect(1, 5, 14, 3, 'stone');
      p.rect(1, 5, 14, 1, 'stoneLight');
      p.rect(3, 9, 10, 1, 'stone');
      p.circle(8, 3.5, 2, 'crystal');
      p.set(7, 2, 'white');
      p.outline();
      break;
    case TileId.hull:
      // Борт разбитого корабля: доски с проломами, сквозь которые виден песок, и рёбра шпангоутов
      p.rect(0, 0, TILE, TILE, 'sand');
      for (let y = 0; y < TILE; y += 3) {
        const gap = rng.int(0, 15);
        for (let x = 0; x < TILE; x++) {
          if (Math.abs(x - gap) < 2 && rng.next() < 0.7) continue;
          p.set(x, y, 'woodDark');
          p.set(x, y + 1, 'wood');
        }
      }
      for (const x of [3, 11]) p.rect(x, 0, 2, TILE, 'barkDark');
      p.rect(3, 0, 1, TILE, 'bark');
      p.rect(11, 0, 1, TILE, 'bark');
      p.set(rng.int(1, 14), rng.int(1, 14), 'leafDark');
      break;
    case TileId.mast:
      p.ellipse(8, 9, 6, 5, 'sand');
      p.rect(6, 1, 4, 13, 'wood');
      p.rect(6, 1, 1, 13, 'woodLight');
      p.rect(3, 4, 10, 2, 'woodDark');
      p.rect(9, 6, 5, 5, 'tent');
      p.rect(9, 10, 5, 1, 'tentDark');
      p.outline();
      break;
    case TileId.cauldron:
      p.ellipse(8, 10, 6, 4.5, 'outline');
      p.ellipse(8, 9.5, 5.5, 4, 'metalDark');
      p.ellipse(8, 7.5, 5, 2, 'potionGreen');
      p.set(6, 7, 'slimeLight');
      p.set(10, 8, 'slimeLight');
      p.rect(3, 14, 2, 1, 'fire');
      p.rect(11, 14, 2, 1, 'fire');
      p.rect(7, 14, 2, 1, 'fireLight');
      p.outline();
      break;
    case TileId.web:
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI;
        p.line(8 - Math.cos(a) * 7, 8 - Math.sin(a) * 7, 8 + Math.cos(a) * 7, 8 + Math.sin(a) * 7, 'white');
      }
      for (const r of [2, 4.5, 7])
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          p.set(Math.round(8 + Math.cos(a) * r), Math.round(8 + Math.sin(a) * r), 'stoneLight');
        }
      break;
    case TileId.bones:
      p.line(3, 11, 9, 9, 'bone');
      p.line(4, 12, 10, 10, 'boneDark');
      p.circle(11, 7, 2.5, 'bone');
      p.set(10, 7, 'outline');
      p.set(12, 7, 'outline');
      p.rect(10, 9, 3, 1, 'boneDark');
      p.line(2, 5, 5, 7, 'bone');
      p.outline();
      break;
    case TileId.rails:
      for (let y = 1; y < TILE; y += 4) p.rect(2, y, 12, 2, 'woodDark');
      p.rect(4, 0, 1, TILE, 'metal');
      p.rect(11, 0, 1, TILE, 'metal');
      break;
    case TileId.oreVein:
      p.circle(8, 9, 6, 'stoneDark');
      p.circle(7.5, 8.5, 5, 'stone');
      p.rect(5, 6, 3, 1, 'stoneLight');
      for (const [x, y] of [
        [6, 9],
        [9, 7],
        [10, 10],
        [7, 12],
      ] as const) {
        p.rect(x, y, 2, 1, 'ore');
        p.set(x, y, 'gold');
      }
      p.outline();
      break;
    case TileId.berryBush:
      p.circle(8, 9, 5.5, 'leafDark');
      p.circle(7.5, 8.5, 4.5, 'leaf');
      p.circle(6, 7, 1.5, 'leafLight');
      for (const [x, y] of [
        [5, 9],
        [8, 6],
        [10, 9],
        [7, 11],
        [11, 7],
      ] as const) {
        p.set(x, y, 'berry');
        p.set(x + 1, y, 'berryLight');
      }
      p.outline();
      break;
    case TileId.herbPlant:
      for (let i = 0; i < 3; i++) {
        const x = 4 + i * 4;
        p.line(x, 14, x + rng.int(-1, 1), 8, 'leafDark');
        p.rect(x - 1, 9 + (i % 2), 3, 2, 'herb');
        p.set(x, 7, 'flowerBlue');
      }
      break;
    case TileId.mushrooms:
      for (const [x, y, r] of [
        [5, 10, 2.5],
        [10, 8, 2],
        [11, 12, 1.5],
      ] as const) {
        p.rect(x, y, 1, 3, 'apron');
        p.ellipse(x, y, r, r * 0.7, 'flowerRed');
        p.set(x - 1, y - 1, 'white');
      }
      p.outline();
      break;
    case TileId.stump:
      p.ellipse(8, 11, 5, 3, 'barkDark');
      p.rect(3, 7, 10, 4, 'bark');
      p.ellipse(8, 7, 5, 2.5, 'woodLight');
      p.ellipse(8, 7, 2.5, 1, 'wood');
      p.set(14, 12, 'leaf');
      p.outline();
      break;
    case TileId.fallenLog:
      p.rect(1, 7, 13, 6, 'bark');
      p.rect(1, 7, 13, 1, 'woodLight');
      p.rect(1, 11, 13, 2, 'barkDark');
      p.ellipse(14, 10, 1.5, 3, 'woodLight');
      p.set(14, 10, 'wood');
      p.rect(rng.int(3, 9), 6, 3, 1, 'leaf');
      p.outline();
      break;
    case TileId.lily:
      waves(p, rng, 'water', 'waterLight', 'waterDeep');
      p.ellipse(6, 7, 3, 2.5, 'leafLight');
      p.set(6, 7, 'water');
      p.set(7, 7, 'water');
      p.ellipse(11, 11, 2, 1.5, 'leaf');
      p.set(5, 6, 'flowerRed');
      break;
    case TileId.crystal:
      p.ellipse(8, 13, 5, 2, 'stoneDark');
      p.line(8, 1, 8, 12, 'crystal');
      p.rect(6, 3, 4, 10, 'crystal');
      p.rect(9, 3, 1, 10, 'crystalDark');
      p.rect(2, 7, 3, 6, 'crystalDark');
      p.rect(11, 8, 3, 5, 'crystal');
      p.set(7, 4, 'white');
      p.set(12, 9, 'white');
      p.outline();
      break;
    case TileId.signpost:
      p.rect(7, 4, 2, 11, 'woodDark');
      p.rect(2, 3, 10, 3, 'wood');
      p.rect(12, 4, 1, 1, 'wood');
      p.rect(5, 7, 9, 3, 'wood');
      p.rect(4, 8, 1, 1, 'wood');
      p.rect(3, 4, 6, 1, 'woodDark');
      p.rect(7, 8, 5, 1, 'woodDark');
      p.outline();
      break;
    case TileId.lamppost:
      p.rect(7, 5, 2, 10, 'metalDark');
      p.rect(5, 14, 6, 1, 'metalDark');
      p.rect(5, 1, 6, 5, 'metalDark');
      p.rect(6, 2, 4, 3, 'fireLight');
      p.set(7, 2, 'white');
      p.outline();
      break;
    case TileId.flowerbed:
      p.rect(1, 4, 14, 9, 'dirtDark');
      p.rect(1, 4, 14, 1, 'dirt');
      for (let i = 0; i < 9; i++) {
        const x = rng.int(2, 13);
        const y = rng.int(5, 11);
        p.set(x, y + 1, 'grassDark');
        p.set(x, y, rng.pick<PaletteKey>(['flowerRed', 'flowerYellow', 'flowerBlue', 'white']));
      }
      break;
    case TileId.statue:
      p.rect(3, 12, 10, 3, 'stoneDark');
      p.rect(4, 11, 8, 1, 'stone');
      p.rect(6, 5, 4, 6, 'stone');
      p.circle(8, 3, 2, 'stone');
      p.rect(10, 5, 3, 1, 'stone');
      p.rect(12, 1, 1, 5, 'stoneLight');
      p.rect(6, 5, 1, 6, 'stoneLight');
      p.rect(rng.int(5, 8), 7, 2, 2, 'leaf');
      p.outline();
      break;
    case TileId.iceRock:
      p.circle(8, 9, 6, 'crystalDark');
      p.circle(7.5, 8.5, 5, 'ice');
      p.rect(5, 5, 3, 2, 'white');
      p.line(6, 10, 10, 7, 'crystalDark');
      p.outline();
      break;
    case TileId.cart:
      p.rect(2, 4, 12, 7, 'wood');
      p.rect(2, 4, 12, 1, 'woodLight');
      p.rect(2, 10, 12, 1, 'woodDark');
      p.circle(4, 12, 2.5, 'woodDark');
      p.circle(12, 12, 2.5, 'woodDark');
      p.set(4, 12, 'metal');
      p.set(12, 12, 'metal');
      p.rect(4, 2, 3, 2, 'ore');
      p.rect(8, 2, 3, 2, 'stone');
      p.outline();
      break;
    case TileId.woodpile:
      for (let r = 0; r < 3; r++)
        for (let k = 0; k < 3 - r; k++) {
          const x = 3 + k * 4 + r * 2;
          const y = 11 - r * 3;
          p.circle(x + 1, y, 1.8, 'woodLight');
          p.set(x + 1, y, 'wood');
        }
      p.outline();
      break;
    case TileId.hideRack:
      p.rect(2, 2, 1, 13, 'woodDark');
      p.rect(13, 2, 1, 13, 'woodDark');
      p.rect(1, 2, 14, 1, 'wood');
      p.rect(4, 3, 8, 8, 'boar');
      p.rect(5, 4, 6, 6, 'boarDark');
      p.rect(3, 3, 1, 2, 'boar');
      p.rect(12, 3, 1, 2, 'boar');
      p.outline();
      break;
    case TileId.mineEntrance:
      p.rect(0, 0, TILE, TILE, 'rockGroundDark');
      p.rect(3, 4, 10, 12, 'void');
      p.rect(2, 3, 2, 13, 'woodDark');
      p.rect(12, 3, 2, 13, 'woodDark');
      p.rect(1, 2, 14, 2, 'wood');
      p.rect(4, 15, 1, 1, 'metal');
      p.rect(11, 15, 1, 1, 'metal');
      break;
    case TileId.cactus:
      // Сухой колючий куст пустоши
      p.rect(7, 3, 3, 12, 'leaf');
      p.rect(7, 3, 1, 12, 'leafLight');
      p.rect(3, 6, 2, 5, 'leaf');
      p.rect(3, 10, 4, 2, 'leaf');
      p.rect(12, 5, 2, 4, 'leaf');
      p.rect(10, 8, 3, 2, 'leaf');
      p.set(8, 2, 'flowerYellow');
      p.outline();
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
