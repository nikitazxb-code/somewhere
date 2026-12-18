// Адаптер YouTube Playables. SDK подключается тегом с youtube.com в index.html
// раньше кода игры, как требует документация YouTube (решение пользователя).
import { BasePlatform } from './BasePlatform';

type Unsub = () => void;

/** Та часть ytgame, которой пользуется игра (имена по документации Playables SDK). */
export interface YtGameLike {
  readonly IN_PLAYABLES_ENV: boolean;
  readonly game: {
    firstFrameReady(): void;
    gameReady(): void;
    saveData(data: string): Promise<void>;
    loadData(): Promise<string>;
  };
  readonly system: {
    isAudioEnabled(): boolean;
    onAudioEnabledChange(cb: (enabled: boolean) => void): Unsub;
    onPause(cb: () => void): Unsub;
    onResume(cb: () => void): Unsub;
    getLanguage(): Promise<string>;
  };
  readonly ads: {
    requestInterstitialAd(): Promise<void>;
    requestRewardedAd(rewardId: string): Promise<boolean>;
  };
  readonly engagement: {
    sendScore(score: { value: number }): Promise<void>;
  };
}

/** Награда за рекламу в игре одна: возрождение на месте. */
const REWARD_ID = 'revive';

export class YouTubePlatform extends BasePlatform {
  readonly name = 'youtube';
  private lang = 'en';

  constructor(private yt: YtGameLike) {
    super();
  }

  async init(): Promise<void> {
    const s = this.yt.system;
    this.audioEnabled = s.isAudioEnabled();
    s.onAudioEnabledChange((on) => this.setAudio(on));
    s.onPause(() => this.setPaused('platform', true));
    s.onResume(() => this.setPaused('platform', false));
    try {
      const l = await s.getLanguage();
      if (l) this.lang = l.slice(0, 2).toLowerCase();
    } catch {
      // Язык по умолчанию
    }
  }

  protected doFirstFrameReady(): void {
    this.yt.game.firstFrameReady();
  }

  protected doGameReady(): void {
    this.yt.game.gameReady();
  }

  protected async doLoad(): Promise<string | null> {
    const v = await this.yt.game.loadData();
    return v ? v : null;
  }

  protected doSave(data: string): Promise<void> {
    return this.yt.game.saveData(data);
  }

  async showRewarded(): Promise<boolean> {
    this.setPaused('ad', true);
    try {
      return await this.yt.ads.requestRewardedAd(REWARD_ID);
    } catch {
      return false;
    } finally {
      this.setPaused('ad', false);
    }
  }

  async showInterstitial(): Promise<void> {
    this.setPaused('ad', true);
    try {
      await this.yt.ads.requestInterstitialAd();
    } catch {
      // Реклама не показалась: играем дальше
    } finally {
      this.setPaused('ad', false);
    }
  }

  language(): string {
    return this.lang;
  }

  async submitScore(score: number): Promise<void> {
    await this.yt.engagement.sendScore({ value: Math.floor(score) }).catch(() => undefined);
  }
}
