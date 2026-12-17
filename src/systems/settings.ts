import type { GameContext } from './context';
import { hasKey, resolveLang, setKeyNamer, setLang, t } from './I18n';
import { BIND_ACTIONS, keyLabel } from '../input/keyBindings';

/** Подпись клавиши: особые названия берутся из словаря (key.Space и т. п.). */
export function keyText(code: string): string {
  return keyLabel(code, (n) => (hasKey(`key.${n}`) ? t(`key.${n}`) : null));
}

/** Применить настройки из сохранения: язык, размер интерфейса и громкость. */
export function applySettings(ctx: GameContext): void {
  const s = ctx.saves.file.settings;
  setLang(s.lang ?? resolveLang(ctx.platform.language()));
  ctx.uiScale = s.uiScale;
  ctx.audio.setVolumes(s.music, s.sfx);
  ctx.input.bindings = s.keys;
  setKeyNamer((a) => {
    const action = BIND_ACTIONS.find((x) => x === a);
    return action ? keyText(s.keys[action]) : null;
  });
}
