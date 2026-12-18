// Адаптер Playgama Bridge. Сам SDK (playgama-bridge.js) лежит в бандле
// и подключается в index.html раньше кода игры (см. vite.config.ts).
import { BasePlatform } from './BasePlatform';

/** Ключ сохранения в хранилище Bridge. */
const SAVE_KEY = 'somewhere_save';

type Listener = (value: unknown) => void;

/** Та часть API Bridge, которой пользуется игра (имена по документации Bridge 2.5). */
export interface BridgeLike {
  initialize(): Promise<void>;
  on(event: string, cb: Listener): void;
  off(event: string, cb?: Listener): void;
  readonly EVENT_NAME: {
    readonly PAUSE_STATE_CHANGED: string;
    readonly AUDIO_STATE_CHANGED: string;
    readonly INTERSTITIAL_STATE_CHANGED: string;
    readonly REWARDED_STATE_CHANGED: string;
  };
  readonly platform: {
    readonly id: string;
    readonly language: string;
    readonly isAudioEnabled: boolean;
    readonly isPaused: boolean;
    sendMessage(message: string): Promise<unknown>;
  };
  readonly storage: {
    get(key: string, tryParseJson?: boolean): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
  };
  readonly advertisement: {
    readonly isInterstitialSupported: boolean;
    readonly isRewardedSupported: boolean;
    showInterstitial(placement?: string | null): void;
    showRewarded(placement?: string | null): void;
  };
}

export class BridgePlatform extends BasePlatform {
  readonly name = 'bridge';

  constructor(private bridge: BridgeLike) {
    super();
  }

  async init(): Promise<void> {
    const b = this.bridge;
    await b.initialize();
    // Начальное состояние читаем сами: события приходят только при смене
    this.audioEnabled = b.platform.isAudioEnabled;
    b.on(b.EVENT_NAME.AUDIO_STATE_CHANGED, ((on: boolean) => this.setAudio(on)) as Listener);
    b.on(b.EVENT_NAME.PAUSE_STATE_CHANGED, ((paused: boolean) =>
      this.setPaused('platform', paused)) as Listener);
    if (b.platform.isPaused) this.setPaused('platform', true);
  }

  protected doFirstFrameReady(): void {
    // У Bridge нет отдельного сигнала первого кадра: на YouTube его шлёт сам Bridge
  }

  protected doGameReady(): void {
    void this.bridge.platform.sendMessage('game_ready').catch(() => undefined);
  }

  protected async doLoad(): Promise<string | null> {
    const v = await this.bridge.storage.get(SAVE_KEY, false);
    return typeof v === 'string' && v.length > 0 ? v : null;
  }

  protected doSave(data: string): Promise<void> {
    return this.bridge.storage.set(SAVE_KEY, data);
  }

  showRewarded(): Promise<boolean> {
    const ads = this.bridge.advertisement;
    if (!ads.isRewardedSupported) return Promise.resolve(false);
    let rewarded = false;
    return this.runAd(
      this.bridge.EVENT_NAME.REWARDED_STATE_CHANGED,
      () => ads.showRewarded(),
      (state) => {
        // Награда только по состоянию rewarded, не по закрытию
        if (state === 'rewarded') rewarded = true;
      },
    ).then(() => rewarded);
  }

  showInterstitial(): Promise<void> {
    const ads = this.bridge.advertisement;
    if (!ads.isInterstitialSupported) return Promise.resolve();
    return this.runAd(this.bridge.EVENT_NAME.INTERSTITIAL_STATE_CHANGED, () => ads.showInterstitial());
  }

  language(): string {
    return (this.bridge.platform.language || 'en').slice(0, 2).toLowerCase();
  }

  /** Показ рекламы: пауза на время показа, завершение по closed или failed. */
  private runAd(event: string, show: () => void, onState?: (state: string) => void): Promise<void> {
    const b = this.bridge;
    return new Promise((resolve) => {
      const cb = ((state: string) => {
        onState?.(state);
        if (state === 'opened') this.setPaused('ad', true);
        if (state === 'closed' || state === 'failed') {
          b.off(event, cb);
          this.setPaused('ad', false);
          resolve();
        }
      }) as Listener;
      b.on(event, cb);
      try {
        show();
      } catch {
        b.off(event, cb);
        this.setPaused('ad', false);
        resolve();
      }
    });
  }
}
