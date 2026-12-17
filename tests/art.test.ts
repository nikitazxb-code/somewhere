import { describe, expect, it } from 'vitest';
import { drawArrow, drawCampfire, drawFireball, drawPuff, drawSpit } from '../src/art/effects';
import { drawCoin, drawItemIcon, ICON_SIZE } from '../src/art/items';
import { drawMob, MOB_FRAMES } from '../src/art/mobs';
import { PixelCanvas } from '../src/art/PixelCanvas';
import { GAME_DATA } from '../src/data/gameData';
import { ITEM_SHAPES } from '../src/data/types';
import { mobsForBiome, pickWeighted } from '../src/systems/spawnTable';
import { Biome } from '../src/world/biomes';

const filled = (p: PixelCanvas) => p.data.filter((c) => c !== null).length;

describe('процедурные спрайты', () => {
  it('линия с дробными координатами завершается', () => {
    const p = new PixelCanvas(12, 12);
    p.line(2.5, 9, 9.5, 2.3, 'white');
    expect(filled(p)).toBeGreaterThan(5);
  });

  it('все формы иконок рисуются и не пустые', () => {
    for (const shape of ITEM_SHAPES) {
      const p = drawItemIcon(shape, ['metal', 'bark', 'gold']);
      expect(p.width).toBe(ICON_SIZE);
      expect(filled(p), shape).toBeGreaterThan(8);
    }
    expect(filled(drawCoin())).toBeGreaterThan(4);
  });

  it('все мобы рисуются во всех кадрах', () => {
    for (const m of GAME_DATA.mobs.values())
      for (let f = 0; f < MOB_FRAMES; f++) {
        const p = drawMob(m.sprite, f);
        expect(p.width).toBe(m.sprite.size);
        expect(filled(p), `${m.id}:${f}`).toBeGreaterThan(20);
      }
  });

  it('эффекты рисуются', () => {
    for (const p of [drawArrow(), drawSpit(), drawFireball(0), drawFireball(1), drawCampfire(0), drawPuff(0)])
      expect(filled(p)).toBeGreaterThan(3);
  });
});

describe('таблица спавна', () => {
  it('в лесу водятся волки, на болоте гнильцы, в океане никого', () => {
    expect(mobsForBiome(Biome.forest).map((m) => m.id)).toContain('wolf');
    expect(mobsForBiome(Biome.swamp).map((m) => m.id)).toContain('rotling');
    expect(mobsForBiome(Biome.deepWater)).toHaveLength(0);
  });

  it('выбор с весами учитывает вес', () => {
    const list = [
      { id: 'a', weight: 0 },
      { id: 'b', weight: 1 },
    ];
    for (let i = 0; i < 20; i++) expect(pickWeighted(list, () => i / 20)?.id).toBe('b');
    expect(pickWeighted([], () => 0.5)).toBeNull();
  });
});
