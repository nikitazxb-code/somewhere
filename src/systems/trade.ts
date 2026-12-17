// Торговля: цены, ассортимент, покупка и продажа. Чистые функции.
import type { ItemDef } from '../data/types';
import { hashCoords } from '../world/rng';
import type { HeroState } from './HeroState';

/** Скупщик платит половину цены. */
export const SELL_RATE = 0.5;
/** Сколько товаров у торговца одной деревни (зелья есть всегда). */
export const STOCK_SIZE = 8;
const ALWAYS = ['potion_small', 'bread', 'arrows'];

export function buyPrice(def: ItemDef): number {
  return Math.max(1, def.value);
}

export function sellPrice(def: ItemDef): number {
  return Math.max(1, Math.floor(def.value * SELL_RATE));
}

/** Ассортимент торговца деревни: обязательные товары и детерминированная выборка. */
export function stockFor(seed: number, villageId: number, all: readonly string[]): string[] {
  const base = ALWAYS.filter((id) => all.includes(id));
  const rest = all.filter((id) => !base.includes(id));
  const ranked = rest
    .map((id, i) => ({ id, k: hashCoords(seed, villageId, i, 0x7ade) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, Math.max(0, STOCK_SIZE - base.length))
    .map((e) => e.id);
  return [...base, ...rest.filter((id) => ranked.includes(id))];
}

export type TradeResult = 'ok' | 'noGold' | 'none';

export function buy(hero: HeroState, def: ItemDef): TradeResult {
  const price = buyPrice(def);
  if (hero.gold < price) return 'noGold';
  hero.addGold(-price);
  hero.addItem(def.id);
  return 'ok';
}

/** Продать одну штуку из сумки (надетое лежит не в сумке и не продаётся). */
export function sell(hero: HeroState, def: ItemDef): TradeResult {
  if (def.kind === 'quest') return 'none';
  if (!hero.removeItem(def.id)) return 'none';
  hero.addGold(sellPrice(def));
  return 'ok';
}
