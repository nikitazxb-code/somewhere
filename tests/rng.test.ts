import { describe, expect, it } from 'vitest';
import { hashCoords, parseSeed, randomAt, Rng } from '../src/world/rng';

describe('Rng', () => {
  it('один seed даёт одну последовательность', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  it('разные seed дают разные последовательности', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    const same = Array.from({ length: 50 }, () => a.next() === b.next()).filter(Boolean).length;
    expect(same).toBeLessThan(3);
  });

  it('значения в нужных диапазонах', () => {
    const r = new Rng(7);
    for (let i = 0; i < 5000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(-3, 3);
      expect(n).toBeGreaterThanOrEqual(-3);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it('распределение примерно равномерное', () => {
    const r = new Rng(99);
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) buckets[Math.floor(r.next() * 10)]++;
    for (const b of buckets) expect(Math.abs(b - 2000)).toBeLessThan(250);
  });
});

describe('hashCoords', () => {
  it('не зависит от порядка вызовов', () => {
    const order1 = [hashCoords(5, 1, 2), hashCoords(5, 3, 4), hashCoords(5, -7, 9)];
    const order2 = [hashCoords(5, -7, 9), hashCoords(5, 3, 4), hashCoords(5, 1, 2)].reverse();
    expect(order1).toEqual(order2);
  });

  it('различает координаты, seed и соль', () => {
    expect(hashCoords(1, 0, 1)).not.toBe(hashCoords(1, 1, 0));
    expect(hashCoords(1, 5, 5)).not.toBe(hashCoords(2, 5, 5));
    expect(hashCoords(1, 5, 5, 0)).not.toBe(hashCoords(1, 5, 5, 1));
    expect(randomAt(1, 2, 3)).toBeLessThan(1);
  });
});

describe('parseSeed', () => {
  it('число берётся как есть, текст хешируется стабильно', () => {
    expect(parseSeed('12345')).toBe(12345);
    expect(parseSeed(' eldoria ')).toBe(parseSeed('eldoria'));
    expect(parseSeed('a')).not.toBe(parseSeed('b'));
  });
});
