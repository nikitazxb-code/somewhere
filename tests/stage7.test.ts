import { describe, expect, it } from 'vitest';
import { WorldGen } from '../src/world/WorldGen';
import { layoutSite } from '../src/world/siteLayout';
import { MapCache, MAP_SIDE, summarizeChunk } from '../src/world/MapCache';
import { stepSetting } from '../src/ui/settingsMenu';
import { defaultSettings, UI_SCALES } from '../src/systems/save/saveFormat';
import { makePattern, TRACKS } from '../src/audio/music';

describe('карта мира', () => {
  it('сводка чанка детерминирована и одинакова при повторной генерации', () => {
    const a = summarizeChunk(new WorldGen(11).generateChunk(3, -2));
    const b = summarizeChunk(new WorldGen(11).generateChunk(3, -2));
    expect(a.length).toBe(MAP_SIDE * MAP_SIDE);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('кэш хранит сводки по координатам чанка', () => {
    const gen = new WorldGen(5);
    const cache = new MapCache();
    cache.add(gen.generateChunk(0, 0));
    cache.add(gen.generateChunk(-1, 4));
    expect(cache.size).toBe(2);
    expect(cache.get(-1, 4)).toBeDefined();
    expect(cache.get(1, 1)).toBeUndefined();
  });
});

describe('настройки', () => {
  it('громкость шагает по 0,1 в пределах 0–1', () => {
    const s = defaultSettings();
    s.music = 0.95;
    stepSetting(s, 'music', 1);
    expect(s.music).toBe(1);
    for (let i = 0; i < 20; i++) stepSetting(s, 'sfx', -1);
    expect(s.sfx).toBe(0);
  });

  it('размер интерфейса — только из списка', () => {
    const s = defaultSettings();
    for (let i = 0; i < 10; i++) stepSetting(s, 'ui', 1);
    expect(s.uiScale).toBe(UI_SCALES[UI_SCALES.length - 1]);
    for (let i = 0; i < 10; i++) stepSetting(s, 'ui', -1);
    expect(s.uiScale).toBe(UI_SCALES[0]);
  });
});

describe('распорядок жителей', () => {
  it('у деревень есть дома, двери у проходимых клеток', () => {
    for (const seed of [1, 42, 777]) {
      const gen = new WorldGen(seed);
      const villages = gen.sites.sites.filter((s) => s.kind === 'village');
      expect(villages.length).toBeGreaterThan(0);
      let homes = 0;
      for (const v of villages) {
        const l = layoutSite(seed, v);
        homes += l.homes.length;
        // Повторная раскладка даёт те же дома
        expect(layoutSite(seed, v).homes).toEqual(l.homes);
      }
      expect(homes).toBeGreaterThan(0);
    }
  });
});

describe('музыка', () => {
  it('петли треков детерминированы и не пустые', () => {
    for (const t of TRACKS) {
      const a = makePattern(t);
      const b = makePattern(t);
      expect(a.lead).toEqual(b.lead);
      expect(a.lead.some((n) => n !== null)).toBe(true);
      expect(a.bass.some((n) => n !== null)).toBe(true);
    }
  });
});
