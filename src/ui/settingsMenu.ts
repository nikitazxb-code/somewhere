// Настройки: громкость музыки и эффектов, размер интерфейса, язык. Общие для меню и паузы.
import { getLang, LANGS, t } from '../systems/I18n';
import { UI_SCALES, type Settings } from '../systems/save/saveFormat';
import type { MenuRow } from './MenuPanel';

const VOLUME_STEP = 0.1;

export function settingValue(s: Settings, id: string): string {
  switch (id) {
    case 'music':
      return `${Math.round(s.music * 100)}%`;
    case 'sfx':
      return `${Math.round(s.sfx * 100)}%`;
    case 'ui':
      return `${Math.round(s.uiScale * 100)}%`;
    case 'lang':
      return t(`lang.${s.lang ?? getLang()}`);
    default:
      return '';
  }
}

export function settingsRows(s: Settings): MenuRow[] {
  const step = (id: string, label: string): MenuRow => ({
    kind: 'stepper',
    id,
    label: t(label),
    value: settingValue(s, id),
  });
  return [
    step('music', 'settings.music'),
    step('sfx', 'settings.sfx'),
    step('ui', 'settings.ui'),
    step('lang', 'settings.lang'),
    { kind: 'button', id: 'back', text: t('menu.back'), primary: true },
  ];
}

/** Изменить настройку на шаг. Возвращает true, если что-то поменялось. */
export function stepSetting(s: Settings, id: string, dir: -1 | 1): boolean {
  const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10) / 10;
  switch (id) {
    case 'music': {
      const v = clamp(s.music + dir * VOLUME_STEP);
      if (v === s.music) return false;
      s.music = v;
      return true;
    }
    case 'sfx': {
      const v = clamp(s.sfx + dir * VOLUME_STEP);
      if (v === s.sfx) return false;
      s.sfx = v;
      return true;
    }
    case 'ui': {
      const i = UI_SCALES.findIndex((x) => x === s.uiScale);
      const next = UI_SCALES[Math.min(UI_SCALES.length - 1, Math.max(0, i + dir))] ?? 1;
      if (next === s.uiScale) return false;
      s.uiScale = next;
      return true;
    }
    case 'lang': {
      const cur = s.lang ?? getLang();
      const i = LANGS.indexOf(cur);
      s.lang = LANGS[(i + dir + LANGS.length) % LANGS.length] ?? cur;
      return true;
    }
    default:
      return false;
  }
}
