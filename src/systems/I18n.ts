import en from '../../data/i18n/en.json';
import ru from '../../data/i18n/ru.json';

export type Lang = 'ru' | 'en';
export const LANGS: readonly Lang[] = ['ru', 'en'];
export type Dict = Record<string, string>;

/** Проверка словаря при загрузке: только строковые значения. */
export function validateDict(raw: unknown, name: string): Dict {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw new Error(`i18n ${name}: ожидается объект`);
  const out: Dict = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v !== 'string') throw new Error(`i18n ${name}: ключ ${k} не строка`);
    out[k] = v;
  }
  return out;
}

const DICTS: Record<Lang, Dict> = {
  ru: validateDict(ru, 'ru'),
  en: validateDict(en, 'en'),
};

/** Язык по коду площадки: русский для ru, иначе английский. */
export function resolveLang(code: string): Lang {
  return code.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

let current: Lang = 'en';

export function setLang(lang: Lang): void {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

/** Перевод по ключу. Подстановка {name} из params. Нет ключа: вернёт сам ключ. */
export function t(key: string, params?: Record<string, string | number>): string {
  const s = DICTS[current][key] ?? DICTS.en[key] ?? key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, p: string) => (p in params ? String(params[p]) : m));
}

export function dictFor(lang: Lang): Dict {
  return DICTS[lang];
}
