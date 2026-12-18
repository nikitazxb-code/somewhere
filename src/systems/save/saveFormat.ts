// Формат файла сохранения: версия, настройки и игра (seed и изменения относительно него).
import { ARMOR_SLOTS, type ArmorSlot } from '../../data/types';
import { LANGS, type Lang } from '../I18n';
import { defaultBindings, parseBindings, type KeyBindings } from '../../input/keyBindings';
import { parsePins, type MapPin } from '../mapPins';

export const SAVE_VERSION = 1;

export interface Settings {
  /** Громкость 0–1. */
  music: number;
  sfx: number;
  /** Размер интерфейса. */
  uiScale: number;
  /** null — язык площадки. */
  lang: Lang | null;
  /** Подсказки управления на экране. */
  hints: boolean;
  /** Раскладка клавиатуры. */
  keys: KeyBindings;
}

export const UI_SCALES = [0.85, 1, 1.15, 1.3] as const;

export function defaultSettings(): Settings {
  return { music: 0.6, sfx: 0.8, uiScale: 1, lang: null, hints: true, keys: defaultBindings() };
}

export interface Point {
  x: number;
  y: number;
}

export interface HeroSave {
  hp: number;
  stamina: number;
  level: number;
  xp: number;
  gold: number;
  weapon: string;
  equipped: Partial<Record<ArmorSlot, string>>;
  inventory: [string, number][];
  perks: [string, number][];
  pendingPerks: number;
  perkOffer: string[];
}

export interface SideSave {
  key: string;
  quest: string;
  village: number;
  target: number | null;
  progress: number;
  status: 'active' | 'ready' | 'done';
}

export interface GameSave {
  seed: number;
  /** Seed, как его ввёл игрок (для меню). */
  seedText: string;
  name: string;
  /** Игровое время с начала, с. */
  time: number;
  /** Позиция на поверхности, пиксели. */
  pos: Point;
  respawn: Point;
  hero: HeroSave;
  main: string;
  shards: string[];
  tracked: string;
  side: SideSave[];
  chests: string[];
  bosses: string[];
  villages: number[];
  /** Исследованное, см. exploredCodec. */
  explored: string;
  /** Собранные места: [x, y, тайл, до-когда, ...] (см. Harvest). */
  harvest: number[];
  /** Метки игрока на карте. */
  pins: MapPin[];
}

export interface SaveFile {
  version: number;
  settings: Settings;
  game: GameSave | null;
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, def: number, min = -Infinity, max = Infinity): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

function str(v: unknown, def: string): string {
  return typeof v === 'string' ? v : def;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function numList(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [];
}

function pairs(v: unknown): [string, number][] {
  if (!Array.isArray(v)) return [];
  const out: [string, number][] = [];
  for (const p of v)
    if (Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'number' && p[1] > 0)
      out.push([p[0], Math.floor(p[1])]);
  return out;
}

function point(v: unknown): Point | null {
  if (!isObj(v)) return null;
  const x = num(v.x, NaN);
  const y = num(v.y, NaN);
  return Number.isNaN(x) || Number.isNaN(y) ? null : { x, y };
}

function parseSettings(v: unknown): Settings {
  const d = defaultSettings();
  if (!isObj(v)) return d;
  const lang = LANGS.find((l) => l === v.lang) ?? null;
  return {
    music: num(v.music, d.music, 0, 1),
    sfx: num(v.sfx, d.sfx, 0, 1),
    uiScale: UI_SCALES.find((s) => s === v.uiScale) ?? d.uiScale,
    lang,
    hints: typeof v.hints === 'boolean' ? v.hints : d.hints,
    keys: parseBindings(v.keys),
  };
}

function parseHero(v: unknown): HeroSave | null {
  if (!isObj(v)) return null;
  const equipped: Partial<Record<ArmorSlot, string>> = {};
  if (isObj(v.equipped))
    for (const slot of ARMOR_SLOTS) {
      const id = v.equipped[slot];
      if (typeof id === 'string') equipped[slot] = id;
    }
  return {
    hp: num(v.hp, 1, 0),
    stamina: num(v.stamina, 0, 0),
    level: Math.floor(num(v.level, 1, 1, 99)),
    xp: num(v.xp, 0, 0),
    gold: Math.floor(num(v.gold, 0, 0)),
    weapon: str(v.weapon, ''),
    equipped,
    inventory: pairs(v.inventory),
    perks: pairs(v.perks),
    pendingPerks: Math.floor(num(v.pendingPerks, 0, 0, 99)),
    perkOffer: strList(v.perkOffer),
  };
}

const STATUSES = ['active', 'ready', 'done'] as const;

function parseSide(v: unknown): SideSave[] {
  if (!Array.isArray(v)) return [];
  const out: SideSave[] = [];
  for (const s of v) {
    if (!isObj(s) || typeof s.key !== 'string' || typeof s.quest !== 'string') continue;
    const status = STATUSES.find((x) => x === s.status);
    if (!status) continue;
    out.push({
      key: s.key,
      quest: s.quest,
      village: Math.floor(num(s.village, 0)),
      target: typeof s.target === 'number' ? Math.floor(s.target) : null,
      progress: Math.floor(num(s.progress, 0, 0)),
      status,
    });
  }
  return out;
}

function parseGame(v: unknown): GameSave | null {
  if (!isObj(v)) return null;
  const pos = point(v.pos);
  const hero = parseHero(v.hero);
  if (typeof v.seed !== 'number' || !pos || !hero) return null;
  return {
    seed: v.seed >>> 0,
    seedText: str(v.seedText, String(v.seed)),
    name: str(v.name, '').slice(0, 16),
    time: num(v.time, 0, 0),
    pos,
    respawn: point(v.respawn) ?? pos,
    hero,
    main: str(v.main, 'meet_mentor'),
    shards: strList(v.shards),
    tracked: str(v.tracked, 'main'),
    side: parseSide(v.side),
    chests: strList(v.chests),
    bosses: strList(v.bosses),
    villages: numList(v.villages),
    explored: str(v.explored, ''),
    harvest: numList(v.harvest).map(Math.floor),
    pins: parsePins(v.pins),
  };
}

/**
 * Миграции: из версии n в n+1. Версия 0 — первые черновые сохранения,
 * где в корне лежала сама игра без настроек.
 */
const MIGRATIONS: Record<number, (o: Obj) => Obj> = {
  0: (o) => ({ version: 1, settings: defaultSettings(), game: o }),
};

export function migrate(o: Obj): Obj {
  let cur = o;
  let v = Math.floor(num(cur.version, 0));
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) break;
    cur = step(cur);
    v = Math.floor(num(cur.version, v + 1));
  }
  return cur;
}

export function emptySave(): SaveFile {
  return { version: SAVE_VERSION, settings: defaultSettings(), game: null };
}

/** Разобрать строку из платформы. Пустое или битое — чистое сохранение. */
export function parseSaveFile(text: string | null): SaveFile {
  if (!text) return emptySave();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return emptySave();
  }
  if (!isObj(raw)) return emptySave();
  // Сохранение из будущей версии не трогаем: лучше начать заново, чем сломать
  if (num(raw.version, 0) > SAVE_VERSION) return emptySave();
  const o = migrate(raw);
  return { version: SAVE_VERSION, settings: parseSettings(o.settings), game: parseGame(o.game) };
}

export function serializeSaveFile(f: SaveFile): string {
  return JSON.stringify({ ...f, version: SAVE_VERSION });
}
