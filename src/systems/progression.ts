// Уровни, перки и производные статы героя: чистые функции, покрыты тестами.
import type { ItemDef, PerkDef, PerkStat } from '../data/types';
import type { RandomFn } from './combat';

export const MAX_LEVEL = 25;
/** Прибавка к здоровью за уровень. Урон за уровень даёт levelBonus (combat.ts). */
export const LEVEL_HP = 10;
export const PERK_CHOICES = 3;

/** Опыт, нужный для перехода с уровня level на следующий. */
export function xpToNext(level: number): number {
  return 30 * level + 10 * level * level;
}

export interface XpResult {
  level: number;
  xp: number;
  gained: number;
}

/** Добавить опыт: может дать несколько уровней сразу. На последнем уровне опыт не копится. */
export function applyXp(level: number, xp: number, gain: number): XpResult {
  let lv = level;
  let cur = xp + Math.max(0, gain);
  while (lv < MAX_LEVEL && cur >= xpToNext(lv)) {
    cur -= xpToNext(lv);
    lv++;
  }
  if (lv >= MAX_LEVEL) cur = 0;
  return { level: lv, xp: cur, gained: lv - level };
}

export type PerkRanks = ReadonlyMap<string, number>;

/** Сумма эффектов всех взятых перков по одному стату. */
export function perkTotal(stat: PerkStat, ranks: PerkRanks, perks: ReadonlyMap<string, PerkDef>): number {
  let sum = 0;
  for (const [id, rank] of ranks) sum += (perks.get(id)?.effects[stat] ?? 0) * rank;
  return sum;
}

/** До n разных перков, которые ещё можно улучшить. Перемешивание Фишера — Йетса. */
export function offerPerks(
  perks: ReadonlyMap<string, PerkDef>,
  ranks: PerkRanks,
  rand: RandomFn,
  n = PERK_CHOICES,
): string[] {
  const pool = [...perks.values()].filter((p) => (ranks.get(p.id) ?? 0) < p.maxRank).map((p) => p.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const a = pool[i] as string;
    pool[i] = pool[j] as string;
    pool[j] = a;
  }
  return pool.slice(0, n);
}

/**
 * Какой расходник съесть быстрой кнопкой: самый слабый, который закрывает
 * недостающее здоровье; если такого нет — самый сильный. null — нечего есть.
 */
export function pickHealItem(
  missing: number,
  owned: Iterable<[string, number]>,
  items: ReadonlyMap<string, ItemDef>,
  healMul = 1,
): string | null {
  let cover: { id: string; heal: number } | null = null;
  let best: { id: string; heal: number } | null = null;
  for (const [id, n] of owned) {
    const heal = (items.get(id)?.use?.heal ?? 0) * healMul;
    if (n <= 0 || heal <= 0) continue;
    if (heal >= missing && (!cover || heal < cover.heal)) cover = { id, heal };
    if (!best || heal > best.heal) best = { id, heal };
  }
  return (cover ?? best)?.id ?? null;
}
