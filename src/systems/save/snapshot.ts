// Перевод живого состояния в сохранение и обратно. Неизвестные id (данные поменялись) отбрасываются.
import { GAME_DATA } from '../../data/gameData';
import { SHARDS } from '../../data/types';
import type { Explored } from '../../world/Explored';
import type { HeroState } from '../HeroState';
import { MAIN_STAGES, type QuestState } from '../QuestState';
import type { WorldChanges } from '../WorldChanges';
import { decodeExplored, encodeExplored } from './exploredCodec';
import type { HeroSave, SideSave } from './saveFormat';

export function heroToSave(h: HeroState): HeroSave {
  return {
    hp: h.hp,
    stamina: Math.round(h.stamina),
    level: h.level,
    xp: h.xp,
    gold: h.gold,
    weapon: h.weaponId,
    equipped: { ...h.equipped },
    inventory: [...h.inventory.entries()],
    perks: [...h.perks.entries()],
    pendingPerks: h.pendingPerks,
    perkOffer: [...h.perkOffer],
  };
}

export function applyHero(h: HeroState, s: HeroSave): void {
  const items = GAME_DATA.items;
  h.level = s.level;
  h.xp = s.xp;
  h.gold = s.gold;
  if (items.get(s.weapon)?.weapon) h.weaponId = s.weapon;
  for (const k of Object.keys(h.equipped) as (keyof typeof h.equipped)[]) delete h.equipped[k];
  for (const [slot, id] of Object.entries(s.equipped) as [keyof typeof s.equipped, string][])
    if (items.get(id)?.armor?.slot === slot) h.equipped[slot] = id;
  h.inventory.clear();
  for (const [id, n] of s.inventory) if (items.has(id)) h.inventory.set(id, n);
  h.perks.clear();
  for (const [id, n] of s.perks) {
    const def = GAME_DATA.perks.get(id);
    if (def) h.perks.set(id, Math.min(n, def.maxRank));
  }
  h.pendingPerks = s.pendingPerks;
  h.perkOffer = s.perkOffer.filter((id) => GAME_DATA.perks.has(id));
  h.recalc();
  // После recalc: здоровье не выше максимума, но и не ноль (герой не грузится мёртвым)
  h.hp = Math.max(1, Math.min(s.hp, h.maxHp));
  h.stamina = Math.min(s.stamina, h.maxStamina);
  h.changed.emit();
}

export function sideToSave(q: QuestState): SideSave[] {
  return [...q.side.values()].map((s) => ({
    key: s.key,
    quest: s.def.id,
    village: s.village,
    target: s.target,
    progress: s.progress,
    status: s.status,
  }));
}

export function applyQuests(
  q: QuestState,
  main: string,
  shards: string[],
  side: SideSave[],
  tracked: string,
): void {
  q.main = MAIN_STAGES.find((m) => m === main) ?? 'meet_mentor';
  q.shards.clear();
  for (const s of SHARDS) if (shards.includes(s)) q.shards.add(s);
  q.side.clear();
  for (const s of side) {
    const def = GAME_DATA.quests.get(s.quest);
    if (!def) continue;
    q.side.set(s.key, { ...s, def, progress: Math.min(s.progress, def.count) });
  }
  q.tracked = tracked === 'main' || q.side.get(tracked)?.status !== 'done' ? tracked : 'main';
  if (!q.side.has(q.tracked)) q.tracked = 'main';
  q.changed.emit();
}

export function applyChanges(c: WorldChanges, chests: string[], bosses: string[], villages: number[]): void {
  c.openedChests.clear();
  c.defeatedBosses.clear();
  c.visitedVillages.clear();
  for (const id of chests) c.openedChests.add(id);
  for (const id of bosses) c.defeatedBosses.add(id);
  for (const id of villages) c.visitedVillages.add(id);
}

export function exploredToSave(e: Explored): string {
  return encodeExplored(e.entries());
}

export function applyExplored(e: Explored, text: string): void {
  e.load(decodeExplored(text));
}
