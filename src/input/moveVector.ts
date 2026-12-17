// Чистые функции для вектора движения: без Phaser, покрываются тестами.

export interface Vec2 {
  x: number;
  y: number;
}

export const STICK_DEADZONE = 0.15;

export function length(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

/** Нормализация; нулевой вектор остаётся нулевым. */
export function normalize(v: Vec2): Vec2 {
  const len = length(v);
  return len > 1e-9 ? { x: v.x / len, y: v.y / len } : { x: 0, y: 0 };
}

/** Вектор клавиатуры: диагональ не быстрее прямой. */
export function keyboardVector(left: boolean, right: boolean, up: boolean, down: boolean): Vec2 {
  return normalize({ x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) });
}

/** Вектор стика по смещению пальца от центра; длина 0..1 с мёртвой зоной. */
export function stickVector(dx: number, dy: number, radius: number): Vec2 {
  if (radius <= 0) return { x: 0, y: 0 };
  const len = Math.hypot(dx, dy) / radius;
  if (len < STICK_DEADZONE) return { x: 0, y: 0 };
  const k = Math.min(1, (len - STICK_DEADZONE) / (1 - STICK_DEADZONE)) / (len * radius);
  return { x: dx * k, y: dy * k };
}

/** Направление к цели; ноль, если уже дошли. */
export function seekVector(from: Vec2, to: Vec2, arriveRadius: number): Vec2 {
  const d = { x: to.x - from.x, y: to.y - from.y };
  return length(d) <= arriveRadius ? { x: 0, y: 0 } : normalize(d);
}

/** Приоритет: клавиатура, затем стик, затем цель мыши. */
export function combineMove(keys: Vec2, stick: Vec2, seek: Vec2): Vec2 {
  if (length(keys) > 0) return keys;
  if (length(stick) > 0) return stick;
  return seek;
}

export type Facing = 'down' | 'up' | 'left' | 'right';

/** Направление взгляда по вектору; при нуле остаётся прежнее. */
export function facingOf(v: Vec2, prev: Facing): Facing {
  if (Math.abs(v.x) < 1e-6 && Math.abs(v.y) < 1e-6) return prev;
  if (Math.abs(v.x) > Math.abs(v.y)) return v.x > 0 ? 'right' : 'left';
  return v.y > 0 ? 'down' : 'up';
}

export function facingVector(f: Facing): Vec2 {
  switch (f) {
    case 'down':
      return { x: 0, y: 1 };
    case 'up':
      return { x: 0, y: -1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}
