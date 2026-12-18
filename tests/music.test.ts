import { describe, expect, it } from 'vitest';
import { audibleRange } from '../src/audio/glitchTheme';

describe('цикл основной темы', () => {
  it('отрезает тишину в начале и в конце трека', () => {
    const rate = 100;
    const a = new Float32Array(1000);
    const b = new Float32Array(1000);
    // Звук с 0,5 с до 8 с в левом канале и до 8,5 с в правом
    for (let i = 50; i < 800; i++) a[i] = 0.2;
    for (let i = 60; i < 850; i++) b[i] = -0.2;
    const r = audibleRange([a, b], rate);
    expect(r.start).toBeCloseTo(0.5);
    expect(r.end).toBeCloseTo(8.5);
  });

  it('полностью тихий трек целиком', () => {
    const r = audibleRange([new Float32Array(200)], 100);
    expect(r).toEqual({ start: 0, end: 2 });
  });
});
