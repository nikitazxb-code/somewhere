import type { PlatformService } from '../platform/PlatformService';
import { emptySave, parseSaveFile, serializeSaveFile, type GameSave, type SaveFile } from './save/saveFormat';

/** Жёсткий предел площадки (YouTube) — 3 МБ; цель — до 500 КБ. */
export const SAVE_HARD_LIMIT = 3_000_000;
/** Задержка автосохранения: несколько событий подряд дают одну запись. */
const DEBOUNCE_MS = 1500;

/**
 * Сохранение только через платформу. Сначала load(), потом любые записи;
 * записи идут по очереди и не перекрываются.
 */
export class SaveManager {
  file: SaveFile = emptySave();
  /** Снимок текущей игры (задаёт GameScene, пока она идёт). */
  gameSource: (() => GameSave) | null = null;
  lastSize = 0;
  lastError: unknown = null;
  private loaded = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(private platform: PlatformService) {}

  async load(): Promise<SaveFile> {
    try {
      this.file = parseSaveFile(await this.platform.load());
    } catch (e) {
      this.lastError = e;
      this.file = emptySave();
    }
    this.loaded = true;
    return this.file;
  }

  get hasGame(): boolean {
    return this.file.game !== null;
  }

  /** Автосохранение вскоре (после значимого прогресса). */
  request(): void {
    if (!this.loaded) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, DEBOUNCE_MS);
  }

  /** Записать сейчас (пауза площадки, настройки, важные события). */
  flush(): Promise<void> {
    if (!this.loaded) return this.queue;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.gameSource) this.file.game = this.gameSource();
    let text = serializeSaveFile(this.file);
    // Аварийный предел: без карты исследованного игра всё равно продолжится
    if (text.length > SAVE_HARD_LIMIT && this.file.game) {
      this.file.game = { ...this.file.game, explored: '' };
      text = serializeSaveFile(this.file);
    }
    this.lastSize = text.length;
    this.queue = this.queue
      .then(() => this.platform.save(text))
      .catch((e: unknown) => {
        this.lastError = e;
      });
    return this.queue;
  }
}
