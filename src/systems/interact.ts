import type { Vec2 } from '../input/moveVector';

/** То, с чем можно взаимодействовать кнопкой действия. */
export interface Interactable {
  x: number;
  y: number;
  /** Дистанция в пикселях мира. */
  reach: number;
  /** Подсказка: ключ i18n и параметры (name переводится). */
  hint: string;
  params?: Record<string, string | number>;
  /** Постоянный ключ цели (для движущихся жителей), чтобы подсказка не повторялась. */
  key?: string;
  act(): void;
}

/** Ближайшая цель в пределах своей дистанции или null. */
export function nearestInteractable(list: Iterable<Interactable>, p: Vec2): Interactable | null {
  let best: Interactable | null = null;
  let bestD = Infinity;
  for (const it of list) {
    const d = Math.hypot(it.x - p.x, it.y - p.y);
    if (d <= it.reach && d < bestD) {
      best = it;
      bestD = d;
    }
  }
  return best;
}
