// Единый интерфейс площадки. Остальной код игры не знает, где он запущен.

export type Unsubscribe = () => void;

export interface PlatformService {
  readonly name: string;
  /** Инициализация SDK. Вызывается до старта игры. */
  init(): Promise<void>;
  /** Первый кадр (заставка) показан. */
  firstFrameReady(): void;
  /** Игрок может играть. Вызывается один раз. */
  gameReady(): void;
  onPause(cb: () => void): Unsubscribe;
  onResume(cb: () => void): Unsubscribe;
  isAudioEnabled(): boolean;
  onAudioChange(cb: (enabled: boolean) => void): Unsubscribe;
  /** Сохранение строки. Нельзя вызывать до завершения load(). */
  save(data: string): Promise<void>;
  load(): Promise<string | null>;
  /** true, если игрок досмотрел и получает награду. */
  showRewarded(): Promise<boolean>;
  showInterstitial(): Promise<void>;
  /** Код языка площадки, например 'ru' или 'en'. */
  language(): string;
  submitScore?(score: number): Promise<void>;
}
