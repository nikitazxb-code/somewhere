import type { LootTable } from '../data/types';
import type { RandomFn } from './combat';

export interface LootResult {
  gold: number;
  items: { id: string; count: number }[];
}

function intIn(lo: number, hi: number, rand: RandomFn): number {
  return lo + Math.floor(rand() * (hi - lo + 1));
}

/** Бросок таблицы лута: каждый дроп проверяется независимо. */
export function rollLoot(table: LootTable, rand: RandomFn): LootResult {
  const gold = intIn(table.gold[0], table.gold[1], rand);
  const items: LootResult['items'] = [];
  for (const d of table.drops)
    if (rand() < d.chance) items.push({ id: d.item, count: intIn(d.count[0], d.count[1], rand) });
  return { gold, items };
}
