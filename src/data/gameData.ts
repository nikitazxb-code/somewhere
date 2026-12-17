import itemsJson from '../../data/items.json';
import lootJson from '../../data/loot.json';
import mobsJson from '../../data/mobs.json';
import perksJson from '../../data/perks.json';
import type { GameData, ItemDef, MobDef } from './types';
import { parseGameData } from './validate';

/** Игровые данные, проверенные при загрузке модуля. */
export const GAME_DATA: GameData = parseGameData(itemsJson, mobsJson, lootJson, perksJson);

export function itemDef(id: string): ItemDef {
  const it = GAME_DATA.items.get(id);
  if (!it) throw new Error(`Нет предмета ${id}`);
  return it;
}

export function mobDef(id: string): MobDef {
  const m = GAME_DATA.mobs.get(id);
  if (!m) throw new Error(`Нет моба ${id}`);
  return m;
}
