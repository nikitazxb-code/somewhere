// Плавные стыки земли, варианты текстур и мелкие детали (камешки, трава, грибы).
// Только отрисовка: данные мира и сохранения от этого не зависят.
import { hashCoords } from '../world/rng';
import type { PaletteKey } from './palette';
import { PixelCanvas } from './PixelCanvas';
import { drawTile, TILE, TILE_COUNT, TileId } from './tiles';

/** Размер кусочка стыка: четверть тайла. */
export const EDGE = TILE / 2;

interface Group {
  /** Тайлы земли группы (первый — образец для стыка). */
  tiles: number[];
  /** Цвет кромки стыка (крайний пиксель наползающей земли). */
  rim: PaletteKey | null;
}

/** Группы земли по возрастанию приоритета: старшая наползает на младшую. */
const GROUPS: Group[] = [
  { tiles: [TileId.sand], rim: 'sandDark' },
  { tiles: [TileId.wasteGround, TileId.wasteCracked], rim: 'wasteDark' },
  { tiles: [TileId.rockGround], rim: 'rockGroundDark' },
  { tiles: [TileId.dirt], rim: 'dirtDark' },
  { tiles: [TileId.swampGround], rim: 'mudDark' },
  { tiles: [TileId.forestFloor], rim: 'forestFloorDark' },
  { tiles: [TileId.grass, TileId.grass2, TileId.grassFlowers], rim: 'grassDark' },
  { tiles: [TileId.hillGrass], rim: 'hillGrassDark' },
  { tiles: [TileId.snow], rim: 'snowShade' },
  { tiles: [TileId.ford], rim: 'waterLight' },
  { tiles: [TileId.bogWater], rim: 'bogLight' },
  { tiles: [TileId.water], rim: 'waterLight' },
  { tiles: [TileId.deepWater], rim: null },
  { tiles: [TileId.road], rim: 'roadDark' },
  { tiles: [TileId.cobble], rim: 'stoneDark' },
];
export const GROUP_COUNT = GROUPS.length;

const GROUP_OF = new Int8Array(256).fill(-1);
GROUPS.forEach((g, i) => g.tiles.forEach((t) => (GROUP_OF[t] = i)));

/** Группа стыка тайла земли или −1 (чёткий край: доски, плитка, подземелье). */
export function groupOf(id: number): number {
  return GROUP_OF[id] ?? -1;
}

// Глубина наползания вдоль края (пиксели): своя «рваная» линия на каждую сторону
const DEPTH: number[][] = [
  [3, 3, 4, 4, 3, 2, 2, 3, 3, 4, 3, 3, 2, 3, 4, 3],
  [3, 2, 2, 3, 4, 4, 3, 3, 2, 3, 3, 4, 4, 3, 2, 3],
  [3, 4, 3, 2, 2, 3, 3, 4, 4, 3, 2, 3, 3, 2, 3, 3],
  [3, 3, 2, 3, 4, 3, 3, 2, 2, 3, 4, 4, 3, 3, 2, 3],
];
const d = (side: number, t: number) => DEPTH[side]?.[t] ?? 3;

/** Форма кусочка: стык сбоку, стык сверху/снизу, внутренний угол, внешний угол. */
export const SHAPES = 4;

/** Покрытие тайла 16×16 наползающей землёй для квадранта q и формы s. */
function coverage(q: number, s: number): boolean[] {
  const right = (q & 1) === 1;
  const bottom = (q & 2) === 2;
  const out: boolean[] = [];
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      // Расстояние до стороны соседа (W/E) и до стороны (N/S)
      const hx = right ? TILE - 1 - x : x;
      const vy = bottom ? TILE - 1 - y : y;
      const hIn = hx < d(right ? 1 : 0, y);
      const vIn = vy < d(bottom ? 3 : 2, x);
      let c: boolean;
      if (s === 0) c = hIn;
      else if (s === 1) c = vIn;
      else if (s === 2) c = hIn || vIn;
      else c = hIn && vIn && hx + vy < Math.max(d(right ? 1 : 0, y), d(bottom ? 3 : 2, x));
      out.push(c);
    }
  return out;
}

/** Кусочки стыков 8×8: индекс = (группа·4 + квадрант)·4 + форма. */
export function drawEdgeTiles(): PixelCanvas[] {
  const out: PixelCanvas[] = [];
  for (const g of GROUPS) {
    const base = drawTile(g.tiles[0] as number);
    for (let q = 0; q < 4; q++)
      for (let s = 0; s < SHAPES; s++) {
        const cov = coverage(q, s);
        const at = (x: number, y: number) => {
          // За краем тайла со стороны соседа — его земля, с другой стороны — пусто
          if (x < 0 || y < 0 || x >= TILE || y >= TILE) return true;
          return cov[y * TILE + x] === true;
        };
        const p = new PixelCanvas(EDGE, EDGE);
        const ox = q & 1 ? EDGE : 0;
        const oy = q & 2 ? EDGE : 0;
        for (let y = 0; y < EDGE; y++)
          for (let x = 0; x < EDGE; x++) {
            const X = ox + x;
            const Y = oy + y;
            if (!at(X, Y)) continue;
            const edge = !at(X - 1, Y) || !at(X + 1, Y) || !at(X, Y - 1) || !at(X, Y + 1);
            // Кромка с пропусками: мягче, чем сплошная линия
            const rim = edge && g.rim && (X * 5 + Y * 3) % 4 !== 0;
            p.set(x, y, rim ? g.rim : base.get(X, Y));
          }
        out.push(p);
      }
  }
  return out;
}

/**
 * Кусочек стыка для квадранта q клетки с группой gc. gh, gv, gd — группы соседей
 * сбоку, сверху/снизу и по диагонали со стороны квадранта. −1 — стыка нет.
 */
export function edgeTile(gc: number, gh: number, gv: number, gd: number, q: number): number {
  if (gc < 0) return -1;
  const cg = Math.max(gh, gv, gd);
  if (cg <= gc) return -1;
  const hasH = gh === cg;
  const hasV = gv === cg;
  const s = hasH && hasV ? 2 : hasH ? 0 : hasV ? 1 : 3;
  return (cg * 4 + q) * SHAPES + s;
}

// --- Варианты текстур земли -------------------------------------------------

/** Тайлы с рисунком «вразброс»: для них есть 2 доп. варианта и отражения. */
const VARIED = [
  TileId.grass,
  TileId.grass2,
  TileId.dirt,
  TileId.sand,
  TileId.forestFloor,
  TileId.swampGround,
  TileId.wasteGround,
  TileId.rockGround,
  TileId.snow,
  TileId.hillGrass,
  TileId.road,
  TileId.water,
  TileId.deepWater,
];
const VARIANTS = 2;
const VARIED_INDEX = new Int8Array(256).fill(-1);
VARIED.forEach((t, i) => (VARIED_INDEX[t] = i));
/** Травяные тайлы только отражаются по горизонтали (травинки растут вверх). */
const NO_FLIP_Y = new Set<number>([TileId.grass, TileId.grass2, TileId.hillGrass]);

const DECOR_START = TILE_COUNT + VARIED.length * VARIANTS;

export interface GroundLook {
  index: number;
  flipX: boolean;
  flipY: boolean;
}

/** Как нарисовать землю в клетке: вариант и отражения по хэшу координат. */
export function groundLook(id: number, tx: number, ty: number): GroundLook {
  const k = VARIED_INDEX[id] ?? -1;
  if (k < 0) return { index: id, flipX: false, flipY: false };
  const h = hashCoords(0x7e44, tx, ty, id);
  const v = h % (VARIANTS + 1);
  return {
    index: v === 0 ? id : TILE_COUNT + k * VARIANTS + v - 1,
    flipX: (h & 0x100) !== 0,
    flipY: !NO_FLIP_Y.has(id) && (h & 0x200) !== 0,
  };
}

// --- Мелкие детали ----------------------------------------------------------

const DecorId = {
  pebbles: 0,
  tuft: 1,
  flowers: 2,
  mushroom: 3,
  twig: 4,
  leaves: 5,
  drift: 6,
  crack: 7,
  sprig: 8,
  ripple: 9,
  cone: 10,
  stones: 11,
} as const;
const DECOR_COUNT = 12;

/** Детали по группе земли: [деталь, доля клеток в тысячных]. */
const DECOR_BY_GROUP: Record<number, [number, number][]> = {
  0: [
    [DecorId.ripple, 50],
    [DecorId.pebbles, 15],
  ],
  1: [
    [DecorId.crack, 45],
    [DecorId.stones, 25],
    [DecorId.twig, 8],
  ],
  2: [
    [DecorId.pebbles, 45],
    [DecorId.stones, 30],
  ],
  3: [
    [DecorId.pebbles, 35],
    [DecorId.twig, 10],
  ],
  4: [
    [DecorId.sprig, 50],
    [DecorId.mushroom, 10],
  ],
  5: [
    [DecorId.leaves, 70],
    [DecorId.twig, 30],
    [DecorId.mushroom, 20],
    [DecorId.cone, 15],
  ],
  6: [
    [DecorId.tuft, 70],
    [DecorId.flowers, 25],
    [DecorId.pebbles, 10],
    [DecorId.mushroom, 4],
  ],
  7: [
    [DecorId.tuft, 55],
    [DecorId.stones, 25],
  ],
  8: [
    [DecorId.drift, 60],
    [DecorId.pebbles, 10],
  ],
  13: [[DecorId.pebbles, 30]],
};

/** Деталь в клетке (индекс кадра тайлсета) или −1. Только на свободной земле. */
export function decorAt(groundId: number, hasObject: boolean, tx: number, ty: number): GroundLook | null {
  if (hasObject) return null;
  const list = DECOR_BY_GROUP[groupOf(groundId)];
  if (!list) return null;
  const h = hashCoords(0xdec0, tx, ty);
  let roll = h % 1000;
  for (const [id, share] of list) {
    if (roll < share) return { index: DECOR_START + id, flipX: (h & 0x10000) !== 0, flipY: false };
    roll -= share;
  }
  return null;
}

function drawDecor(id: number): PixelCanvas {
  const p = new PixelCanvas(TILE, TILE);
  switch (id) {
    case DecorId.pebbles:
      p.rect(4, 10, 2, 1, 'stone');
      p.set(4, 11, 'stoneDark');
      p.set(5, 11, 'stoneDark');
      p.set(10, 6, 'stoneLight');
      p.set(11, 6, 'stone');
      p.set(11, 7, 'stoneDark');
      p.set(8, 13, 'stone');
      break;
    case DecorId.stones:
      p.rect(5, 8, 4, 2, 'stone');
      p.rect(5, 8, 2, 1, 'stoneLight');
      p.rect(5, 10, 4, 1, 'stoneDark');
      p.set(11, 11, 'stone');
      p.set(11, 12, 'stoneDark');
      break;
    case DecorId.tuft:
      for (const [x, h] of [
        [5, 3],
        [6, 4],
        [7, 2],
        [10, 3],
        [11, 2],
      ] as const) {
        p.rect(x, 12 - h, 1, h, 'grassDark');
        p.set(x, 12 - h, 'grassLight');
      }
      break;
    case DecorId.flowers:
      p.set(4, 6, 'flowerYellow');
      p.set(4, 7, 'grassDark');
      p.set(9, 10, 'flowerBlue');
      p.set(9, 11, 'grassDark');
      p.set(12, 5, 'flowerYellow');
      p.set(12, 6, 'grassDark');
      break;
    case DecorId.mushroom:
      p.rect(6, 8, 4, 2, 'flowerRed');
      p.set(7, 8, 'apron');
      p.rect(7, 10, 2, 2, 'apron');
      p.rect(6, 12, 4, 1, 'forestFloorDark');
      break;
    case DecorId.twig:
      p.line(3, 11, 9, 8, 'bark');
      p.set(6, 9, 'deadWood');
      p.set(7, 10, 'bark');
      break;
    case DecorId.leaves:
      p.set(3, 4, 'leafDark');
      p.set(4, 4, 'deadWood');
      p.set(10, 7, 'deadWood');
      p.set(11, 7, 'leafDark');
      p.set(6, 12, 'leafDark');
      p.set(7, 12, 'leaf');
      p.set(12, 13, 'deadWood');
      break;
    case DecorId.drift:
      p.rect(3, 9, 7, 1, 'snowShade');
      p.rect(5, 8, 3, 1, 'snowShade');
      p.rect(9, 13, 4, 1, 'snowShade');
      break;
    case DecorId.crack:
      p.line(3, 5, 7, 8, 'wasteDark');
      p.line(7, 8, 9, 13, 'wasteDark');
      p.set(8, 8, 'wasteDark');
      p.set(10, 8, 'wasteLight');
      break;
    case DecorId.sprig:
      p.rect(6, 7, 1, 5, 'reed');
      p.rect(8, 8, 1, 4, 'reedDark');
      p.set(6, 6, 'deadWoodDark');
      p.rect(10, 12, 3, 1, 'bog');
      break;
    case DecorId.ripple:
      p.rect(3, 6, 4, 1, 'sandDark');
      p.rect(7, 7, 3, 1, 'sandDark');
      p.rect(8, 12, 5, 1, 'sandDark');
      break;
    case DecorId.cone:
      p.rect(7, 9, 2, 3, 'bark');
      p.set(7, 9, 'deadWood');
      p.set(8, 12, 'pineDark');
      break;
  }
  return p;
}

/** Дополнительные кадры тайлсета после основных: варианты земли, затем детали. */
export function drawTileExtras(): PixelCanvas[] {
  const out: PixelCanvas[] = [];
  for (const id of VARIED) for (let v = 1; v <= VARIANTS; v++) out.push(drawTile(id, v));
  for (let i = 0; i < DECOR_COUNT; i++) out.push(drawDecor(i));
  return out;
}
