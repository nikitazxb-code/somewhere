import { describe, expect, it } from 'vitest';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import { dictFor, LANGS, resolveLang } from '../src/systems/I18n';

describe('LocalPlatform', () => {
  it('работает без SDK и без IndexedDB', async () => {
    const p = new LocalPlatform();
    await p.init();
    p.firstFrameReady();
    p.gameReady();
    p.gameReady(); // повторный вызов безопасен
    expect(await p.load()).toBeNull();
    await p.save('{"version":1}');
    expect(await p.load()).toBe('{"version":1}');
  });

  it('save до load запрещён', async () => {
    const p = new LocalPlatform();
    await p.init();
    await expect(p.save('x')).rejects.toThrow();
  });

  it('события паузы, возобновления и звука', async () => {
    const p = new LocalPlatform();
    const log: string[] = [];
    const off = p.onPause(() => log.push('pause'));
    p.onResume(() => log.push('resume'));
    p.onAudioChange((on) => log.push(`audio:${on}`));
    p.simulatePause();
    p.simulateResume();
    p.simulateAudio(false);
    expect(p.isAudioEnabled()).toBe(false);
    off();
    p.simulatePause();
    expect(log).toEqual(['pause', 'resume', 'audio:false']);
  });

  it('реклама ставит игру на паузу и возобновляет', async () => {
    const p = new LocalPlatform();
    const log: string[] = [];
    p.onPause(() => log.push('pause'));
    p.onResume(() => log.push('resume'));
    expect(await p.showRewarded()).toBe(true);
    expect(log).toEqual(['pause', 'resume']);
  });
});

describe('i18n', () => {
  it('языки содержат одинаковые ключи', () => {
    const keys = LANGS.map((l) => Object.keys(dictFor(l)).sort());
    for (const k of keys) expect(k).toEqual(keys[0]);
  });

  it('выбор языка по коду площадки', () => {
    expect(resolveLang('ru-RU')).toBe('ru');
    expect(resolveLang('en')).toBe('en');
    expect(resolveLang('de')).toBe('en');
  });
});
