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

/** Подпись клавиши действия для {key:действие}; задаётся настройками управления. */
let keyName: (action: string) => string | null = () => null;

export function setKeyNamer(fn: (action: string) => string | null): void {
  keyName = fn;
}

export function hasKey(key: string): boolean {
  return key in DICTS[current] || key in DICTS.en;
}

/**
 * Перевод по ключу. Подстановка {name} из params и {key:действие} — текущая клавиша.
 * Нет ключа: вернёт сам ключ.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? DICTS.en[key] ?? key;
  if (s.includes('{key:')) s = s.replace(/\{key:(\w+)\}/g, (m, a: string) => keyName(a) ?? m);
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, p: string) => (p in params ? String(params[p]) : m));
}

export function dictFor(lang: Lang): Dict {
  return DICTS[lang];
}
