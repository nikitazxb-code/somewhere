import { Emitter } from './Emitter';
import type { PlatformService, Unsubscribe } from './PlatformService';

/** Общая логика адаптеров: события и защита «save только после load». */
export abstract class BasePlatform implements PlatformService {
  abstract readonly name: string;

  protected readonly pauseEvents = new Emitter<void>();
  protected readonly resumeEvents = new Emitter<void>();
  protected readonly audioEvents = new Emitter<boolean>();
  protected audioEnabled = true;
  private loaded = false;
  /** Причины паузы: площадка свернула игру, идёт реклама. Игра стоит, пока есть хоть одна. */
  private pauseReasons = new Set<'platform' | 'ad'>();
  private readyCalled = false;
  private firstFrameCalled = false;

  abstract init(): Promise<void>;
  protected abstract doFirstFrameReady(): void;
  protected abstract doGameReady(): void;
  protected abstract doSave(data: string): Promise<void>;
  protected abstract doLoad(): Promise<string | null>;
  abstract showRewarded(): Promise<boolean>;
  abstract showInterstitial(): Promise<void>;
  abstract language(): string;

  /** Включить или снять причину паузы; события только при смене общего состояния. */
  protected setPaused(reason: 'platform' | 'ad', on: boolean): void {
    const was = this.pauseReasons.size > 0;
    if (on) this.pauseReasons.add(reason);
    else this.pauseReasons.delete(reason);
    const now = this.pauseReasons.size > 0;
    if (now && !was) this.pauseEvents.emit();
    else if (!now && was) this.resumeEvents.emit();
  }

  /** Сменить состояние звука площадки. */
  protected setAudio(enabled: boolean): void {
    if (enabled === this.audioEnabled) return;
    this.audioEnabled = enabled;
    this.audioEvents.emit(enabled);
  }

  firstFrameReady(): void {
    if (this.firstFrameCalled) return;
    this.firstFrameCalled = true;
    this.doFirstFrameReady();
  }

  gameReady(): void {
    if (this.readyCalled) return;
    this.readyCalled = true;
    this.doGameReady();
  }

  onPause(cb: () => void): Unsubscribe {
    return this.pauseEvents.on(cb);
  }

  onResume(cb: () => void): Unsubscribe {
    return this.resumeEvents.on(cb);
  }

  isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  onAudioChange(cb: (enabled: boolean) => void): Unsubscribe {
    return this.audioEvents.on(cb);
  }

  async load(): Promise<string | null> {
    const data = await this.doLoad();
    this.loaded = true;
    return data;
  }

  async save(data: string): Promise<void> {
    if (!this.loaded) throw new Error('save() до завершения load()');
    await this.doSave(data);
  }
}
