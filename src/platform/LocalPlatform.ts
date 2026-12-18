import { BasePlatform } from './BasePlatform';
import { playFakeAd } from './fakeAd';

/** Длительность заглушки рекламы, с. */
const FAKE_REWARDED = 5;
const FAKE_INTERSTITIAL = 3;

const DB_NAME = 'eldoria';
const STORE = 'save';
const KEY = 'slot0';

/** Хранилище сохранений для разработки: IndexedDB, а без него память. */
interface SaveStore {
  get(): Promise<string | null>;
  set(data: string): Promise<void>;
}

class MemoryStore implements SaveStore {
  private value: string | null = null;
  async get(): Promise<string | null> {
    return this.value;
  }
  async set(data: string): Promise<void> {
    this.value = data;
  }
}

class IdbStore implements SaveStore {
  private dbPromise: Promise<IDBDatabase>;

  constructor(idb: IDBFactory) {
    this.dbPromise = new Promise((resolve, reject) => {
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async get(): Promise<string | null> {
    const v = await this.tx<unknown>('readonly', (s) => s.get(KEY));
    return typeof v === 'string' ? v : null;
  }

  async set(data: string): Promise<void> {
    await this.tx('readwrite', (s) => s.put(data, KEY));
  }
}

/** Платформа для разработки и обычного хостинга. Работает без SDK. */
export class LocalPlatform extends BasePlatform {
  readonly name = 'local';
  private store: SaveStore = new MemoryStore();

  async init(): Promise<void> {
    try {
      if (typeof indexedDB !== 'undefined') {
        const idbStore = new IdbStore(indexedDB);
        await idbStore.get();
        this.store = idbStore;
      }
    } catch {
      // IndexedDB недоступен (приватный режим и т. п.): остаёмся на памяти
      this.store = new MemoryStore();
    }
  }

  protected doFirstFrameReady(): void {}
  protected doGameReady(): void {}

  protected doLoad(): Promise<string | null> {
    return this.store.get();
  }

  protected doSave(data: string): Promise<void> {
    return this.store.set(data);
  }

  async showRewarded(): Promise<boolean> {
    this.setPaused('ad', true);
    await playFakeAd(FAKE_REWARDED);
    this.setPaused('ad', false);
    return true;
  }

  async showInterstitial(): Promise<void> {
    this.setPaused('ad', true);
    await playFakeAd(FAKE_INTERSTITIAL);
    this.setPaused('ad', false);
  }

  language(): string {
    const lang = typeof navigator !== 'undefined' ? navigator.language : 'en';
    return (lang || 'en').slice(0, 2).toLowerCase();
  }

  // Имитация событий площадки для отладки
  simulatePause(): void {
    this.setPaused('platform', true);
  }

  simulateResume(): void {
    this.setPaused('platform', false);
  }

  simulateAudio(enabled: boolean): void {
    this.setAudio(enabled);
  }
}
