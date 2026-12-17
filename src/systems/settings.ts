import type { GameContext } from './context';
import { resolveLang, setLang } from './I18n';

/** Применить настройки из сохранения: язык, размер интерфейса и громкость. */
export function applySettings(ctx: GameContext): void {
  const s = ctx.saves.file.settings;
  setLang(s.lang ?? resolveLang(ctx.platform.language()));
  ctx.uiScale = s.uiScale;
  ctx.audio.setVolumes(s.music, s.sfx);
}
