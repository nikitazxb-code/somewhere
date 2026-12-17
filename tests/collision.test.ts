import { describe, expect, it } from 'vitest';
import { boxBlocked, moveBox } from '../src/world/collision';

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
});
