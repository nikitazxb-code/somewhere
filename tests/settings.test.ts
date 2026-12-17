import { describe, expect, it } from 'vitest';
import {
  assignKey,
  BIND_ACTIONS,
  defaultBindings,
  keyLabel,
  matches,
  parseBindings,
} from '../src/input/keyBindings';
import { MAX_PINS, nextPinKind, parsePins, togglePin, type MapPin } from '../src/systems/mapPins';
import { defaultSettings, parseSaveFile } from '../src/systems/save/saveFormat';
import { stepSetting, tabRows } from '../src/ui/settingsMenu';
import { COMIC_PAGES, layoutPage } from '../src/ui/comicLayout';

describe('раскладка клавиш', () => {
  it('по умолчанию все действия на разных клавишах', () => {
    const b = defaultBindings();
    expect(new Set(BIND_ACTIONS.map((a) => b[a])).size).toBe(BIND_ACTIONS.length);
  });

  it('стрелки и правый Shift работают вместе с назначенными', () => {
    const b = defaultBindings();
    expect(matches(b, 'up', 'ArrowUp')).toBe(true);
    expect(matches(b, 'up', 'KeyW')).toBe(true);
    expect(matches(b, 'dodge', 'ShiftRight')).toBe(true);
    expect(matches(b, 'attack', 'KeyW')).toBe(false);
  });

  it('занятая клавиша меняется местами, Esc и стрелки не назначаются', () => {
    const b = defaultBindings();
    expect(assignKey(b, 'attack', 'KeyE')).toBe(true);
    expect(b.attack).toBe('KeyE');
    expect(b.action).toBe('Space');
    expect(assignKey(b, 'map', 'Escape')).toBe(false);
    expect(assignKey(b, 'map', 'ArrowLeft')).toBe(false);
    expect(b.map).toBe('KeyM');
  });

  it('битая раскладка из сохранения заменяется на стандартную', () => {
    expect(parseBindings({ up: 'KeyE' })).toEqual(defaultBindings());
    expect(parseBindings({ attack: 'Escape' }).attack).toBe('Space');
    expect(parseBindings({ attack: 'KeyF' }).attack).toBe('KeyF');
    expect(parseBindings('мусор')).toEqual(defaultBindings());
  });

  it('подписи клавиш', () => {
    const none = () => null;
    expect(keyLabel('KeyW', none)).toBe('W');
    expect(keyLabel('Digit1', none)).toBe('1');
    expect(keyLabel('Space', (n) => (n === 'Space' ? 'Пробел' : null))).toBe('Пробел');
  });

  it('раскладка и подсказки сохраняются в настройках', () => {
    const s = defaultSettings();
    s.keys.attack = 'KeyF';
    s.hints = false;
    const f = parseSaveFile(JSON.stringify({ version: 1, settings: s, game: null }));
    expect(f.settings.keys.attack).toBe('KeyF');
    expect(f.settings.hints).toBe(false);
  });
});

describe('экран настроек', () => {
  it('подсказки переключаются', () => {
    const s = defaultSettings();
    expect(stepSetting(s, 'hints', 1)).toBe(true);
    expect(s.hints).toBe(false);
  });

  it('в разделе управления есть каждое действие и сброс', () => {
    const rows = tabRows(defaultSettings(), 'controls', null, false);
    for (const a of BIND_ACTIONS) expect(rows.some((r) => r.id === `bind:${a}`)).toBe(true);
    expect(rows.some((r) => r.id === 'resetKeys')).toBe(true);
  });
});

describe('метки на карте', () => {
  it('касание ставит, повторное рядом убирает', () => {
    const pins: MapPin[] = [];
    expect(togglePin(pins, 10.4, 20.6, 'star', 2)).toBe('added');
    expect(pins).toEqual([{ x: 10, y: 21, kind: 'star' }]);
    expect(togglePin(pins, 11, 21, 'flag', 2)).toBe('removed');
    expect(pins).toHaveLength(0);
  });

  it('не больше лимита', () => {
    const pins: MapPin[] = [];
    for (let i = 0; i < MAX_PINS; i++) togglePin(pins, i * 100, 0, 'dot', 1);
    expect(togglePin(pins, 99999, 0, 'dot', 1)).toBe('full');
  });

  it('разбор из сохранения отбрасывает мусор', () => {
    expect(
      parsePins([
        { x: 1, y: 2, kind: 'flag' },
        { x: 'a', y: 2, kind: 'flag' },
        { x: 1, y: 2, kind: 'x' },
        null,
      ]),
    ).toEqual([{ x: 1, y: 2, kind: 'flag' }]);
    expect(nextPinKind('cross')).toBe('flag');
  });
});

describe('комикс-пролог', () => {
  it('панели страницы лежат внутри страницы при любой ориентации', () => {
    for (const [w, h] of [
      [1280, 720],
      [390, 844],
      [800, 800],
    ] as const)
      COMIC_PAGES.forEach((ids, page) => {
        const rects = layoutPage(page, 10, 10, w, h, 8);
        expect(rects.map((r) => r.id)).toEqual(ids);
        for (const r of rects) {
          expect(r.w).toBeGreaterThan(0);
          expect(r.h).toBeGreaterThan(0);
          for (const [x, y] of r.pts) {
            expect(x).toBeGreaterThanOrEqual(10 - 1e-6);
            expect(y).toBeGreaterThanOrEqual(10 - 1e-6);
            expect(x).toBeLessThanOrEqual(10 + w + 1e-6);
            expect(y).toBeLessThanOrEqual(10 + h + 1e-6);
          }
        }
      });
  });
});
