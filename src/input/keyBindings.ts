// Раскладка клавиатуры: действие → код клавиши (KeyboardEvent.code). Без Phaser, покрыто тестами.

export const BIND_ACTIONS = [
  'up',
  'down',
  'left',
  'right',
  'attack',
  'dodge',
  'action',
  'quick',
  'inventory',
  'journal',
  'perks',
  'map',
] as const;
export type BindAction = (typeof BIND_ACTIONS)[number];
export type KeyBindings = Record<BindAction, string>;

export function defaultBindings(): KeyBindings {
  return {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    attack: 'Space',
    dodge: 'ShiftLeft',
    action: 'KeyE',
    quick: 'Digit1',
    inventory: 'KeyI',
    journal: 'KeyJ',
    perks: 'KeyP',
    map: 'KeyM',
  };
}

/** Стрелки всегда работают для движения, в дополнение к назначенным клавишам. */
const ARROWS: Partial<Record<BindAction, string>> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

/** Клавиши, которые нельзя назначить: Esc закрывает окна, стрелки заняты движением. */
const RESERVED = new Set([
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
  'MetaLeft',
  'MetaRight',
]);

/** Левая и правая клавиши-модификаторы считаются одной. */
export function normalizeCode(code: string): string {
  return code.replace(/Right$/, 'Left').replace(/^Numpad(\d)$/, 'Digit$1');
}

export function canBind(code: string): boolean {
  return code.length > 0 && !RESERVED.has(code);
}

/** Нажатая клавиша относится к действию. */
export function matches(b: KeyBindings, action: BindAction, code: string): boolean {
  const n = normalizeCode(code);
  return normalizeCode(b[action]) === n || ARROWS[action] === code;
}

/** Какое действие висит на клавише (кроме стрелок). */
export function actionOf(b: KeyBindings, code: string): BindAction | null {
  const n = normalizeCode(code);
  return BIND_ACTIONS.find((a) => normalizeCode(b[a]) === n) ?? null;
}

/**
 * Назначить клавишу действию. Если она была у другого действия, они меняются местами,
 * чтобы ни одно действие не осталось без клавиши. Возвращает false, если клавишу нельзя назначить.
 */
export function assignKey(b: KeyBindings, action: BindAction, code: string): boolean {
  if (!canBind(code)) return false;
  const other = actionOf(b, code);
  if (other && other !== action) b[other] = b[action];
  b[action] = code;
  return true;
}

/** Разбор из сохранения: неизвестное и запрещённое заменяется значениями по умолчанию, дубли убираются. */
export function parseBindings(v: unknown): KeyBindings {
  const d = defaultBindings();
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return d;
  const src = v as Record<string, unknown>;
  const out = defaultBindings();
  const used = new Set<string>();
  for (const a of BIND_ACTIONS) {
    const code = src[a];
    if (typeof code === 'string' && canBind(code) && !used.has(normalizeCode(code))) out[a] = code;
    used.add(normalizeCode(out[a]));
  }
  // Значение по умолчанию могло совпасть с чужой назначенной клавишей: тогда полный сброс
  return new Set(BIND_ACTIONS.map((a) => normalizeCode(out[a]))).size === BIND_ACTIONS.length ? out : d;
}

/** Короткая подпись клавиши. Особые названия (Пробел и т. п.) переводит labelOf из i18n. */
export function keyLabel(code: string, special: (name: string) => string | null): string {
  const named = special(normalizeCode(code));
  if (named) return named;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code.replace(/Left$|Right$/, '');
}
