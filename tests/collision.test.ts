import { describe, expect, it } from 'vitest';
import { boxBlocked, findFreeSpot, moveBox } from '../src/world/collision';

const T = 16;
// Стена в столбце тайлов x = 5
const wall = (tx: number) => tx === 5;

describe('коллизии', () => {
  it('свободное движение', () => {
    const p = moveBox({ x: 20, y: 20, w: 8, h: 5 }, 10, -3, T, () => false);
    expect(p.x).toBeCloseTo(30);
    expect(p.y).toBeCloseTo(17);
  });

  it('упирается в стену и не проходит её', () => {
    const p = moveBox({ x: 60, y: 40, w: 8, h: 5 }, 40, 0, T, wall);
    expect(p.x + 4).toBeLessThanOrEqual(80);
    expect(p.x).toBeGreaterThan(70);
  });

  it('быстрый рывок не проскакивает сквозь тайл', () => {
    const p = moveBox({ x: 60, y: 40, w: 8, h: 5 }, 200, 0, T, wall);
    expect(p.x + 4).toBeLessThanOrEqual(80);
  });

  it('скольжение вдоль стены', () => {
    const p = moveBox({ x: 75, y: 40, w: 8, h: 5 }, 10, 10, T, wall);
    expect(p.y).toBeCloseTo(50);
    expect(p.x).toBeLessThanOrEqual(76);
  });

  it('проверка занятого места', () => {
    expect(boxBlocked({ x: 84, y: 40, w: 8, h: 5 }, T, wall)).toBe(true);
    expect(boxBlocked({ x: 40, y: 40, w: 8, h: 5 }, T, wall)).toBe(false);
  });

  it('застрявшего внутри камня выталкивает в ближайшее свободное место', () => {
    // Камень 3×3 тайла вокруг (5,5)
    const rock = (tx: number, ty: number) => tx >= 4 && tx <= 6 && ty >= 4 && ty <= 6;
    const box = { x: 5.5 * T, y: 5.5 * T, w: 8, h: 5 };
    expect(boxBlocked(box, T, rock)).toBe(true);
    const p = findFreeSpot(box, T, rock, 3 * T, 1);
    expect(p).not.toBeNull();
    if (!p) return;
    expect(boxBlocked({ ...box, x: p.x, y: p.y }, T, rock)).toBe(false);
    expect(Math.hypot(p.x - box.x, p.y - box.y)).toBeLessThanOrEqual(2 * T);
  });
});
