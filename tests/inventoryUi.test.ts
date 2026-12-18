import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../src/data/gameData';
import { HeroState } from '../src/systems/HeroState';
import { setLang } from '../src/systems/I18n';
import { cellRect, contains, inventoryLayout, type Rect } from '../src/ui/inventoryLayout';
import { itemLines, sortedInventory } from '../src/ui/itemInfo';

const NO_SAFE = { top: 0, right: 0, bottom: 0, left: 0 };
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

describe('раскладка сумки', () => {
  const screens: [string, number, number, number][] = [
    ['телефон портрет', 375, 812, 3],
    ['маленький телефон', 320, 568, 2],
    ['телефон ландшафт', 812, 375, 3],
    ['планшет', 768, 1024, 2],
    ['ноутбук', 1280, 720, 1],
    ['широкий монитор', 2560, 1080, 1],
  ];
  for (const [name, wc, hc, dpr] of screens)
    it(`${name}: всё внутри окна, кнопки и ячейки не меньше 44 CSS, ничего не пересекается`, () => {
      const L = inventoryLayout(wc * dpr, hc * dpr, dpr, NO_SAFE, GAME_DATA.items.size);
      const screen = { x: 0, y: 0, w: wc * dpr, h: hc * dpr };
      expect(inside(L.panel, screen)).toBe(true);
      expect(L.close.w).toBeGreaterThanOrEqual(44 * dpr);
      expect(L.grid.cell).toBeGreaterThanOrEqual(44 * dpr - 1);
      for (const s of L.slots) {
        expect(s.w).toBeGreaterThanOrEqual(44 * dpr - 1);
        expect(inside(s, L.panel)).toBe(true);
      }
      const perPage = L.grid.cols * L.grid.rows;
      expect(perPage).toBeGreaterThan(0);
      for (let i = 0; i < perPage; i++) {
        const c = cellRect(L, i);
        expect(inside(c, L.panel), `ячейка ${i}`).toBe(true);
        expect(overlap(c, L.details), `ячейка ${i} и описание`).toBe(false);
        for (const s of L.slots) expect(overlap(c, s)).toBe(false);
        if (L.pager) expect(overlap(c, L.pager.prev) || overlap(c, L.pager.next)).toBe(false);
      }
      expect(inside(L.details, L.panel)).toBe(true);
      if (perPage < GAME_DATA.items.size) expect(L.pager).not.toBeNull();
      // Герой, статы и вкладки внутри окна и ни с чем не пересекаются
      const blocks: [string, Rect][] = [
        ['герой', L.doll],
        ['описание', L.details],
        ...L.stats.map((r, i): [string, Rect] => [`стат ${i}`, r]),
        ...L.tabs.map((r, i): [string, Rect] => [`вкладка ${i}`, r]),
        ...L.slots.map((r, i): [string, Rect] => [`слот ${i}`, r]),
      ];
      expect(L.tabs.length).toBe(5);
      for (const tab of L.tabs) {
        expect(tab.w).toBeGreaterThanOrEqual(44 * dpr - 1);
        expect(tab.h).toBeGreaterThanOrEqual(44 * dpr - 1);
      }
      expect(L.doll.h).toBeGreaterThanOrEqual(60 * dpr);
      for (const [na, a] of blocks) {
        expect(inside(a, L.panel), na).toBe(true);
        for (let i = 0; i < perPage; i++)
          expect(overlap(cellRect(L, i), a), `${na} и ячейка ${i}`).toBe(false);
        for (const [nb, b] of blocks) if (a !== b) expect(overlap(a, b), `${na} и ${nb}`).toBe(false);
      }
    });

  it('безопасные зоны телефона учитываются', () => {
    const L = inventoryLayout(1125, 2436, 3, { top: 132, right: 0, bottom: 102, left: 0 }, 10);
    expect(L.panel.y).toBeGreaterThanOrEqual(132);
    expect(L.panel.y + L.panel.h).toBeLessThanOrEqual(2436 - 102);
    expect(contains(L.close, L.close.x + 1, L.close.y + 1)).toBe(true);
  });
});

describe('описание предметов', () => {
  it('порядок: оружие, броня, расходники, ресурсы', () => {
    const inv = new Map([
      ['wood', 3],
      ['potion_small', 1],
      ['helm_iron', 1],
      ['blade_dawn', 1],
      ['sword_iron', 1],
    ]);
    expect(sortedInventory(inv, GAME_DATA.items)).toEqual([
      'blade_dawn',
      'sword_iron',
      'helm_iron',
      'potion_small',
      'wood',
    ]);
  });

  it('сравнение с надетым: лучше зелёным, хуже красным', () => {
    setLang('ru');
    const h = new HeroState();
    const steel = GAME_DATA.items.get('sword_steel');
    const dagger = GAME_DATA.items.get('dagger_rusty');
    if (!steel || !dagger) throw new Error('нет предметов');
    const better = itemLines(steel, h, GAME_DATA.items, false);
    expect(better.find((l) => l.text.startsWith('Урон'))?.tone).toBe('good');
    const worse = itemLines(dagger, h, GAME_DATA.items, false);
    expect(worse.find((l) => l.text.startsWith('Урон'))?.tone).toBe('bad');
    const same = itemLines(steel, h, GAME_DATA.items, true);
    expect(same.every((l) => l.tone !== 'good' && l.tone !== 'bad')).toBe(true);
  });
});
