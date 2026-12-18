import { describe, expect, it } from 'vitest';
import {
  AD_BLESSING,
  AD_INTERVAL,
  AD_START_DELAY,
  AdPacer,
  adGoldReward,
  ashReward,
} from '../src/systems/Ads';
import { BridgePlatform, type BridgeLike } from '../src/platform/BridgePlatform';
import { platformTarget, startPlatform } from '../src/platform/createPlatform';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import { YouTubePlatform, type YtGameLike } from '../src/platform/YouTubePlatform';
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

// Проверка типов: интерфейс адаптера совпадает с настоящим API Bridge
type RealBridge = import('@playgama/bridge').PlaygamaBridge;
export const bridgeShapeMatches = (b: RealBridge): BridgeLike => b;

/** Поддельный Bridge: события вручную, реклама по сценарию. */
function fakeBridge(opts: { audio?: boolean; adStates?: string[]; stored?: unknown } = {}) {
  const listeners = new Map<string, Set<(v: unknown) => void>>();
  const emit = (e: string, v: unknown) => {
    for (const cb of [...(listeners.get(e) ?? [])]) cb(v);
  };
  const store = new Map<string, unknown>();
  if (opts.stored !== undefined) store.set('somewhere_save', opts.stored);
  const sent: string[] = [];
  const EVENT_NAME = {
    PAUSE_STATE_CHANGED: 'pause_state_changed',
    AUDIO_STATE_CHANGED: 'audio_state_changed',
    INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed',
    REWARDED_STATE_CHANGED: 'rewarded_state_changed',
  };
  const playAd = (event: string) => {
    for (const st of opts.adStates ?? ['opened', 'closed']) emit(event, st);
  };
  const b: BridgeLike = {
    initialize: async () => undefined,
    on: (e, cb) => {
      if (!listeners.has(e)) listeners.set(e, new Set());
      listeners.get(e)?.add(cb);
    },
    off: (e, cb) => {
      if (cb) listeners.get(e)?.delete(cb);
      else listeners.delete(e);
    },
    EVENT_NAME,
    platform: {
      id: 'mock',
      language: 'ru',
      isAudioEnabled: opts.audio ?? true,
      isPaused: false,
      sendMessage: async (m: string) => {
        sent.push(m);
      },
    },
    storage: {
      get: async (k: string) => store.get(k) ?? null,
      set: async (k: string, v: unknown) => {
        store.set(k, v);
      },
    },
    advertisement: {
      isInterstitialSupported: true,
      isRewardedSupported: true,
      showInterstitial: () => playAd(EVENT_NAME.INTERSTITIAL_STATE_CHANGED),
      showRewarded: () => playAd(EVENT_NAME.REWARDED_STATE_CHANGED),
    },
  };
  return { b, emit, sent, store, EVENT_NAME };
}

describe('BridgePlatform', () => {
  it('сохранение, язык, game_ready и звук из Bridge', async () => {
    const f = fakeBridge({ audio: false, stored: 'old' });
    const p = new BridgePlatform(f.b);
    await p.init();
    expect(p.isAudioEnabled()).toBe(false);
    expect(p.language()).toBe('ru');
    expect(await p.load()).toBe('old');
    await p.save('new');
    expect(f.store.get('somewhere_save')).toBe('new');
    p.gameReady();
    p.gameReady();
    expect(f.sent).toEqual(['game_ready']);
    const log: boolean[] = [];
    p.onAudioChange((on) => log.push(on));
    f.emit(f.EVENT_NAME.AUDIO_STATE_CHANGED, true);
    expect(log).toEqual([true]);
  });

  it('пауза по событию Bridge', async () => {
    const f = fakeBridge();
    const p = new BridgePlatform(f.b);
    await p.init();
    const log: string[] = [];
    p.onPause(() => log.push('pause'));
    p.onResume(() => log.push('resume'));
    f.emit(f.EVENT_NAME.PAUSE_STATE_CHANGED, true);
    f.emit(f.EVENT_NAME.PAUSE_STATE_CHANGED, false);
    expect(log).toEqual(['pause', 'resume']);
  });

  it('награда только при состоянии rewarded', async () => {
    const yes = new BridgePlatform(fakeBridge({ adStates: ['opened', 'rewarded', 'closed'] }).b);
    await yes.init();
    expect(await yes.showRewarded()).toBe(true);
    const no = new BridgePlatform(fakeBridge({ adStates: ['opened', 'closed'] }).b);
    await no.init();
    expect(await no.showRewarded()).toBe(false);
    const failed = new BridgePlatform(fakeBridge({ adStates: ['failed'] }).b);
    await failed.init();
    expect(await failed.showRewarded()).toBe(false);
  });

  it('реклама не снимает паузу площадки', async () => {
    const f = fakeBridge();
    const p = new BridgePlatform(f.b);
    await p.init();
    const log: string[] = [];
    p.onPause(() => log.push('pause'));
    p.onResume(() => log.push('resume'));
    f.emit(f.EVENT_NAME.PAUSE_STATE_CHANGED, true);
    await p.showInterstitial();
    expect(log).toEqual(['pause']);
    f.emit(f.EVENT_NAME.PAUSE_STATE_CHANGED, false);
    expect(log).toEqual(['pause', 'resume']);
  });
});

function fakeYt(opts: { audio?: boolean; saved?: string; reward?: boolean } = {}) {
  const cbs = {
    pause: [] as (() => void)[],
    resume: [] as (() => void)[],
    audio: [] as ((on: boolean) => void)[],
  };
  const calls: string[] = [];
  let saved = opts.saved ?? '';
  const yt: YtGameLike = {
    IN_PLAYABLES_ENV: true,
    game: {
      firstFrameReady: () => calls.push('firstFrameReady'),
      gameReady: () => calls.push('gameReady'),
      saveData: async (d) => {
        saved = d;
      },
      loadData: async () => saved,
    },
    system: {
      isAudioEnabled: () => opts.audio ?? true,
      onAudioEnabledChange: (cb) => (cbs.audio.push(cb), () => undefined),
      onPause: (cb) => (cbs.pause.push(cb), () => undefined),
      onResume: (cb) => (cbs.resume.push(cb), () => undefined),
      getLanguage: async () => 'ru-RU',
    },
    ads: {
      requestInterstitialAd: async () => undefined,
      requestRewardedAd: async () => opts.reward ?? true,
    },
    engagement: { sendScore: async () => undefined },
  };
  return { yt, cbs, calls, saved: () => saved };
}

describe('YouTubePlatform', () => {
  it('порядок сигналов, язык, сохранение и пустое сохранение', async () => {
    const f = fakeYt();
    const p = new YouTubePlatform(f.yt);
    await p.init();
    expect(p.language()).toBe('ru');
    p.firstFrameReady();
    p.gameReady();
    expect(f.calls).toEqual(['firstFrameReady', 'gameReady']);
    expect(await p.load()).toBeNull();
    await p.save('data');
    expect(f.saved()).toBe('data');
  });

  it('пауза, звук и реклама', async () => {
    const f = fakeYt({ audio: false, reward: false });
    const p = new YouTubePlatform(f.yt);
    await p.init();
    expect(p.isAudioEnabled()).toBe(false);
    const log: string[] = [];
    p.onPause(() => log.push('pause'));
    p.onResume(() => log.push('resume'));
    p.onAudioChange((on) => log.push(`audio:${on}`));
    f.cbs.pause.forEach((cb) => cb());
    f.cbs.resume.forEach((cb) => cb());
    f.cbs.audio.forEach((cb) => cb(true));
    expect(await p.showRewarded()).toBe(false);
    expect(log).toEqual(['pause', 'resume', 'audio:true', 'pause', 'resume']);
  });
});

describe('выбор площадки', () => {
  it('без SDK игра работает на LocalPlatform', async () => {
    expect((await startPlatform('playgama')).name).toBe('local');
    expect((await startPlatform('youtube')).name).toBe('local');
    expect((await startPlatform('development')).name).toBe('local');
  });

  it('Bridge, который не инициализировался, не роняет игру', async () => {
    const f = fakeBridge();
    const g = globalThis as { bridge?: BridgeLike };
    g.bridge = { ...f.b, initialize: () => Promise.reject(new Error('нет сети')) };
    try {
      expect((await startPlatform('playgama')).name).toBe('local');
      g.bridge = f.b;
      expect((await startPlatform('playgama')).name).toBe('bridge');
    } finally {
      delete g.bridge;
    }
  });

  it('режимы сборки', () => {
    expect(platformTarget('playgama')).toBe('playgama');
    expect(platformTarget('youtube')).toBe('youtube');
    expect(platformTarget('production')).toBe('local');
  });
});

describe('межстраничная реклама', () => {
  it('не сразу после старта, не в бою и с интервалом', () => {
    const ads = new AdPacer(0);
    expect(ads.canShow(AD_START_DELAY - 1, false)).toBe(false);
    expect(ads.canShow(AD_START_DELAY, true)).toBe(false);
    expect(ads.canShow(AD_START_DELAY, false)).toBe(true);
    ads.shown(AD_START_DELAY);
    expect(ads.canShow(AD_START_DELAY + AD_INTERVAL - 1, false)).toBe(false);
    expect(ads.canShow(AD_START_DELAY + AD_INTERVAL, false)).toBe(true);
  });
});

describe('награды за рекламу', () => {
  it('золото рекламщика растёт с уровнем', () => {
    expect(adGoldReward(1)).toBe(35);
    expect(adGoldReward(10)).toBeGreaterThan(adGoldReward(5));
    expect(adGoldReward(0)).toBe(adGoldReward(1));
  });

  it('благословение костра заметное и временное', () => {
    expect(AD_BLESSING.damage).toBeGreaterThan(0);
    expect(AD_BLESSING.armor).toBeGreaterThan(0);
    expect(AD_BLESSING.duration).toBeGreaterThan(60);
  });
});

describe('поиск в золе за рекламу', () => {
  it('три вида находок, растут с уровнем', () => {
    expect(ashReward(0, 1)).toEqual({ kind: 'gold', n: 18 });
    expect(ashReward(1, 1)).toEqual({ kind: 'item', id: 'potion_small' });
    expect(ashReward(1, 6)).toEqual({ kind: 'item', id: 'potion_big' });
    expect(ashReward(2, 4)).toEqual({ kind: 'xp', n: 60 });
  });
});
