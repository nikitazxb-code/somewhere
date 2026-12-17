import { describe, expect, it } from 'vitest';
import { BLOCKING_TILES } from '../src/art/tiles';
import { EMPTY, generateTestField } from '../src/world/testField';

describe('generateTestField', () => {
  it('детерминирован по seed', () => {
    expect(generateTestField(123)).toEqual(generateTestField(123));
    expect(generateTestField(123)).not.toEqual(generateTestField(124));
  });

  it('точка старта свободна', () => {
    for (const seed of [1, 2, 3, 4242]) {
      const f = generateTestField(seed);
      const g = f.ground[f.spawn.y]?.[f.spawn.x];
      const o = f.objects[f.spawn.y]?.[f.spawn.x];
      expect(g !== undefined && BLOCKING_TILES.includes(g)).toBe(false);
      expect(o).toBe(EMPTY);
    }
  });
});
