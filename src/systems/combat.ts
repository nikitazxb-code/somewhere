// Формулы боя: чистые функции, покрыты тестами.

/** Источник случайности [0, 1): Rng.next или подмена в тестах. */
export type RandomFn = () => number;

export const SPREAD = 0.1;
export const CRIT_CHANCE = 0.05;
export const CRIT_MULT = 1.5;
/** Неуязвимость после полученного урона, с. */
export const HIT_INVULN = 0.4;

export interface DamageInput {
  weapon: number;
  levelBonus: number;
  armor: number;
}

export interface DamageResult {
  amount: number;
  crit: boolean;
}

/** Урон без случайности: оружие + бонус уровня − броня, минимум 1. */
export function baseDamage({ weapon, levelBonus, armor }: DamageInput): number {
  return Math.max(1, Math.round(weapon + levelBonus - armor));
}

/**
 * Урон с разбросом ±10% и шансом крита 5% (в интерфейсе не показываются).
 * Разброс и крит применяются к атаке до вычета брони, итог не меньше 1.
 */
export function rollDamage(input: DamageInput, rand: RandomFn): DamageResult {
  const spread = 1 + (rand() * 2 - 1) * SPREAD;
  const crit = rand() < CRIT_CHANCE;
  const attack = (input.weapon + input.levelBonus) * spread * (crit ? CRIT_MULT : 1);
  return { amount: Math.max(1, Math.round(attack - input.armor)), crit };
}

/** Бонус урона от уровня героя. */
export function levelBonus(level: number): number {
  return Math.max(0, level - 1) * 2;
}

/** Попадает ли точка в сектор удара: дальность и угол от направления взгляда. */
export function inArc(
  dx: number,
  dy: number,
  dirX: number,
  dirY: number,
  range: number,
  arcDeg: number,
): boolean {
  const dist = Math.hypot(dx, dy);
  if (dist > range) return false;
  if (dist < 1e-6) return true;
  const dlen = Math.hypot(dirX, dirY);
  if (dlen < 1e-6) return true;
  const cos = (dx * dirX + dy * dirY) / (dist * dlen);
  return cos >= Math.cos(((arcDeg / 2) * Math.PI) / 180);
}

/** Сколько золота теряется при смерти. */
export const DEATH_GOLD_LOSS = 0.25;

export function goldAfterDeath(gold: number): number {
  return gold - Math.floor(gold * DEATH_GOLD_LOSS);
}
