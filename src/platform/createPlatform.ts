import { BridgePlatform, type BridgeLike } from './BridgePlatform';
import { LocalPlatform } from './LocalPlatform';
import type { PlatformService } from './PlatformService';
import { YouTubePlatform, type YtGameLike } from './YouTubePlatform';

/** Сборка под площадку: режим Vite (`vite build --mode playgama|youtube`). */
export type PlatformTarget = 'playgama' | 'youtube' | 'local';

export function platformTarget(mode: string): PlatformTarget {
  return mode === 'playgama' || mode === 'youtube' ? mode : 'local';
}

/** Адаптер под сборку. null — SDK площадки не загрузился. */
function sdkPlatform(target: PlatformTarget): PlatformService | null {
  const w = globalThis as { bridge?: BridgeLike; ytgame?: YtGameLike };
  if (target === 'playgama') return w.bridge ? new BridgePlatform(w.bridge) : null;
  // Вне YouTube (локальный запуск сборки) SDK ничего не делает: играем как обычно
  if (target === 'youtube') return w.ytgame?.IN_PLAYABLES_ENV ? new YouTubePlatform(w.ytgame) : null;
  return null;
}

/**
 * Площадка, готовая к работе. Если SDK недоступен или не инициализировался,
 * игра не падает, а работает на LocalPlatform.
 */
export async function startPlatform(mode: string = import.meta.env.MODE): Promise<PlatformService> {
  const sdk = sdkPlatform(platformTarget(mode));
  if (sdk) {
    try {
      await sdk.init();
      return sdk;
    } catch (e) {
      console.warn('SDK площадки недоступен, работаем без него', e);
    }
  }
  const local = new LocalPlatform();
  await local.init();
  return local;
}
