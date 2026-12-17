// Какое поручение даёт староста деревни. Чистые функции от seed и плана мира.
import { GAME_DATA } from '../data/gameData';
import type { QuestDef, QuestType } from '../data/types';
import { hashCoords } from '../world/rng';
import type { Site, SiteKind } from '../world/siteLayout';
import type { SitePlan } from '../world/SitePlan';

/** Где искать цель поручения: виды площадок и радиус от деревни (тайлы). */
const TARGETS: Partial<Record<QuestType, { kinds: SiteKind[]; r: number }>> = {
  find: { kinds: ['ruins', 'camp', 'tower'], r: 350 },
  clear: { kinds: ['camp'], r: 400 },
  retrieve: { kinds: ['ruins', 'tower'], r: 400 },
  deliver: { kinds: ['village'], r: 500 },
};

/** Запасное поручение без цели на карте. */
const FALLBACK = 'q_hides';

export interface QuestOffer {
  def: QuestDef;
  target: Site | null;
}

export function nearestSite(plan: SitePlan, from: Site, kinds: SiteKind[], r: number): Site | null {
  let best: Site | null = null;
  let bestD = Infinity;
  for (const s of plan.sitesNear(from.x, from.y, r)) {
    if (s.id === from.id || !kinds.includes(s.kind)) continue;
    const d = Math.hypot(s.x - from.x, s.y - from.y);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Поручение деревни: вид по seed, цель — ближайшая подходящая площадка. */
export function questForVillage(seed: number, village: Site, plan: SitePlan): QuestOffer {
  const list = [...GAME_DATA.quests.values()];
  const def = list[hashCoords(seed, village.id, 0, 0x9e57) % list.length];
  const fallback = GAME_DATA.quests.get(FALLBACK);
  if (!def || !fallback) throw new Error('Нет поручений в data/quests.json');
  const need = TARGETS[def.type];
  if (!need) return { def, target: null };
  const target = nearestSite(plan, village, need.kinds, need.r);
  return target ? { def, target } : { def: fallback, target: null };
}

const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const;

/** Сторона света от точки к точке (ключ i18n dir.*). */
export function compass(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const i = Math.round(a / (Math.PI / 4));
  return `dir.${DIRS[(i + 8) % 8] ?? 'n'}`;
}
