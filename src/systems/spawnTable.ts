import { GAME_DATA } from '../data/gameData';
import type { MobDef } from '../data/types';
import { Biome } from '../world/biomes';
import type { RandomFn } from './combat';

/** Мобы, которые водятся в биоме (по id биома), с весами из data/mobs.json. */
const BY_BIOME = new Map<number, MobDef[]>();
for (const m of GAME_DATA.mobs.values())
  for (const b of m.biomes) {
    const id = Biome[b];
    const list = BY_BIOME.get(id) ?? [];
    list.push(m);
    BY_BIOME.set(id, list);
  }

export function mobsForBiome(biome: number): readonly MobDef[] {
  return BY_BIOME.get(biome) ?? [];
}

/** Случайный выбор с весами; null для пустого списка или нулевых весов. */
export function pickWeighted<T extends { weight: number }>(list: readonly T[], rand: RandomFn): T | null {
  let total = 0;
  for (const x of list) total += x.weight;
  if (total <= 0) return null;
  let r = rand() * total;
  for (const x of list) {
    r -= x.weight;
    if (r < 0) return x;
  }
  return list[list.length - 1] ?? null;
}
