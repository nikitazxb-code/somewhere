import itemsJson from '../../data/items.json';
import lootJson from '../../data/loot.json';
import mobsJson from '../../data/mobs.json';
import perksJson from '../../data/perks.json';
import npcsJson from '../../data/npcs.json';
import dialoguesJson from '../../data/dialogues.json';
import bossesJson from '../../data/bosses.json';
import questsJson from '../../data/quests.json';
import type { GameData, ItemDef, MobDef } from './types';
import { parseGameData } from './validate';

/** Игровые данные, проверенные при загрузке модуля. */
export const GAME_DATA: GameData = parseGameData({
  items: itemsJson,
  mobs: mobsJson,
  loot: lootJson,
  perks: perksJson,
  npcs: npcsJson,
  dialogues: dialoguesJson,
  bosses: bossesJson,
  quests: questsJson,
});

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
