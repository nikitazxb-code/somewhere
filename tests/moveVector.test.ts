import { describe, expect, it } from 'vitest';
import {
  combineMove,
  facingOf,
  keyboardVector,
  length,
  seekVector,
  STICK_DEADZONE,
  stickVector,
} from '../src/input/moveVector';
import { canvasSize, MIN_VISIBLE_TILES, snapToScreenPixel, worldZoom } from '../src/systems/display';

describe('движение', () => {
  it('диагональ клавиатуры не быстрее прямой', () => {
    expect(length(keyboardVector(false, true, true, false))).toBeCloseTo(1);
    expect(keyboardVector(true, true, false, false)).toEqual({ x: 0, y: 0 });
  });

  it('стик: мёртвая зона и ограничение длины', () => {
    expect(stickVector(STICK_DEADZONE * 50 * 0.5, 0, 50)).toEqual({ x: 0, y: 0 });
    expect(length(stickVector(500, 0, 50))).toBeCloseTo(1);
    const half = length(stickVector(30, 0, 50));
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(1);
  });

  it('цель мыши: ноль при прибытии', () => {
    expect(seekVector({ x: 0, y: 0 }, { x: 1, y: 0 }, 2)).toEqual({ x: 0, y: 0 });
    expect(seekVector({ x: 0, y: 0 }, { x: 10, y: 0 }, 2)).toEqual({ x: 1, y: 0 });
  });

  it('приоритет: клавиатура, стик, мышь', () => {
    const k = { x: 1, y: 0 };
    const s = { x: 0, y: 1 };
    const m = { x: -1, y: 0 };
    expect(combineMove(k, s, m)).toBe(k);
    expect(combineMove({ x: 0, y: 0 }, s, m)).toBe(s);
    expect(combineMove({ x: 0, y: 0 }, { x: 0, y: 0 }, m)).toBe(m);
  });

  it('направление взгляда', () => {
    expect(facingOf({ x: 0, y: 0 }, 'left')).toBe('left');
    expect(facingOf({ x: 0.2, y: -0.9 }, 'down')).toBe('up');
    expect(facingOf({ x: 0.9, y: 0.2 }, 'down')).toBe('right');
  });
});

describe('экран', () => {
  it('масштаб мира целый и не меньше 1', () => {
    for (const [w, h] of [
      [320, 240],
      [1920, 1080],
      [1170, 2532],
      [100, 100],
    ] as const) {
      const z = worldZoom(w, h);
      expect(Number.isInteger(z)).toBe(true);
      expect(z).toBeGreaterThanOrEqual(1);
      // На экране не меньше MIN_VISIBLE_TILES тайлов, если экран не крошечный
      if (Math.min(w, h) >= 16 * MIN_VISIBLE_TILES)
        expect(Math.min(w, h) / (16 * z)).toBeGreaterThanOrEqual(MIN_VISIBLE_TILES);
    }
  });

  it('размер буфера чётный', () => {
    const s = canvasSize(375, 812, 2.625);
    expect(s.width % 2).toBe(0);
    expect(s.height % 2).toBe(0);
  });

  it('привязка камеры к реальному пикселю', () => {
    expect(snapToScreenPixel(10.37, 4) * 4).toBe(41);
  });
});
