import { describe, expect, it } from 'vitest';
import { TileId, TILE } from '../src/art/tiles';
import { shapeOf } from '../src/world/shapes';
import { boxBlocked, moveBox, type BlockedFn } from '../src/world/collision';
import {
  decorAt,
  drawEdgeTiles,
  edgeTile,
  GROUP_COUNT,
  groundLook,
  groupOf,
  SHAPES,
} from '../src/art/terrain';

/** Одиночный камень в тайле (5,5), вокруг пусто. */
const single =
  (id: number): BlockedFn =>
  (tx, ty) =>
    tx === 5 && ty === 5 ? shapeOf(id) : false;

describe('коллизия по форме', () => {
  it('у камня и дерева маска, у стены — весь тайл', () => {
    expect(shapeOf(TileId.rock)).toBeInstanceOf(Uint16Array);
    expect(shapeOf(TileId.tree)).toBeInstanceOf(Uint16Array);
    expect(shapeOf(TileId.wall)).toBe(true);
    expect(shapeOf(TileId.water)).toBe(true);
  });

  it('угол тайла с камнем свободен, середина занята', () => {
    const blocked = single(TileId.rock);
    const o = 5 * TILE;
    expect(boxBlocked({ x: o + 2, y: o + 3, w: 3, h: 2 }, TILE, blocked)).toBe(false);
    expect(boxBlocked({ x: o + 8, y: o + 10, w: 4, h: 3 }, TILE, blocked)).toBe(true);
  });

  it('герой упирается в камень по его краю, а не по клетке', () => {
    const blocked = single(TileId.rock);
    // Идём справа налево на высоте центра камня
    const start = { x: 7 * TILE, y: 5 * TILE + 10, w: 8, h: 5 };
    const end = moveBox(start, -40, 0, TILE, blocked);
    // Остановились внутри клетки камня (у его правого края), не на границе клетки
    expect(end.x).toBeLessThan(6 * TILE + 4);
    expect(boxBlocked({ ...start, x: end.x, y: end.y }, TILE, blocked)).toBe(false);
  });

  it('округлый камень можно обойти скольжением', () => {
    const blocked = single(TileId.rock);
    // Задели камень краем: соскальзываем и проходим дальше
    const start = { x: 5 * TILE + 15, y: 3 * TILE, w: 8, h: 5 };
    const end = moveBox(start, 0, 60, TILE, blocked);
    expect(end.y).toBeGreaterThan(6 * TILE);
  });
});

describe('стыки земли', () => {
  it('кусочков столько, сколько групп × квадрантов × форм', () => {
    expect(drawEdgeTiles().length).toBe(GROUP_COUNT * 4 * SHAPES);
  });

  it('старшая земля наползает на младшую, но не наоборот', () => {
    const grass = groupOf(TileId.grass);
    const sand = groupOf(TileId.sand);
    expect(grass).toBeGreaterThan(sand);
    expect(edgeTile(sand, grass, sand, sand, 0)).toBeGreaterThanOrEqual(0);
    expect(edgeTile(grass, sand, sand, sand, 0)).toBe(-1);
    // Доски и плитка подземелья с чётким краем
    expect(groupOf(TileId.plank)).toBe(-1);
    expect(edgeTile(-1, grass, grass, grass, 0)).toBe(-1);
  });

  it('вид земли и детали зависят только от координат', () => {
    for (let i = 0; i < 50; i++) {
      expect(groundLook(TileId.grass, i, i * 3)).toEqual(groundLook(TileId.grass, i, i * 3));
      expect(decorAt(TileId.forestFloor, false, i * 7, i)).toEqual(
        decorAt(TileId.forestFloor, false, i * 7, i),
      );
    }
    // На клетке с объектом деталей нет
    for (let i = 0; i < 50; i++) expect(decorAt(TileId.grass, true, i, 0)).toBeNull();
  });
});
