import { LocalPlatform } from './LocalPlatform';
import type { PlatformService } from './PlatformService';

/** Выбор адаптера. Реальные SDK (Bridge, YouTube) подключаются на этапе 8. */
export function createPlatform(): PlatformService {
  return new LocalPlatform();
}
