// Метки игрока на карте мира (в тайлах поверхности). Чистые функции, покрыты тестами.

export const PIN_KINDS = ['flag', 'star', 'dot', 'cross'] as const;
export type PinKind = (typeof PIN_KINDS)[number];

export interface MapPin {
  x: number;
  y: number;
  kind: PinKind;
}

/** Больше меток не ставится: сохранение остаётся маленьким. */
export const MAX_PINS = 40;

/** Метка ближе radius к точке (в тайлах) или −1. */
export function pinAt(pins: readonly MapPin[], x: number, y: number, radius: number): number {
  let best = -1;
  let bestD = radius;
  pins.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** Нажатие на карту: снять метку под пальцем или поставить новую. */
export function togglePin(
  pins: MapPin[],
  x: number,
  y: number,
  kind: PinKind,
  radius: number,
): 'added' | 'removed' | 'full' {
  const i = pinAt(pins, x, y, radius);
  if (i >= 0) {
    pins.splice(i, 1);
    return 'removed';
  }
  if (pins.length >= MAX_PINS) return 'full';
  pins.push({ x: Math.round(x), y: Math.round(y), kind });
  return 'added';
}

export function nextPinKind(k: PinKind): PinKind {
  return PIN_KINDS[(PIN_KINDS.indexOf(k) + 1) % PIN_KINDS.length] ?? 'flag';
}

/** Разбор из сохранения: только корректные метки, не больше лимита. */
export function parsePins(v: unknown): MapPin[] {
  if (!Array.isArray(v)) return [];
  const out: MapPin[] = [];
  for (const p of v) {
    if (typeof p !== 'object' || p === null) continue;
    const o = p as Record<string, unknown>;
    const kind = PIN_KINDS.find((k) => k === o.kind);
    if (!kind || typeof o.x !== 'number' || typeof o.y !== 'number') continue;
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
    out.push({ x: Math.round(o.x), y: Math.round(o.y), kind });
    if (out.length >= MAX_PINS) break;
  }
  return out;
}
