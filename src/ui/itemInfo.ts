// Описание предмета и порядок в сумке: чистые функции без Phaser.
import type { PaletteKey } from '../art/palette';
import { ITEM_KINDS, RARITIES, type ArmorSlot, type ItemDef, type Rarity } from '../data/types';
import type { BagFilter } from './inventoryLayout';
import type { HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';

export type Tone = 'normal' | 'good' | 'bad' | 'dim';

export interface InfoLine {
  text: string;
  tone: Tone;
}

export const RARITY_COLOR: Record<Rarity, PaletteKey> = {
  common: 'rarityCommon',
  uncommon: 'rarityUncommon',
  rare: 'rarityRare',
  legendary: 'rarityLegendary',
};

/** Слоты экипировки в порядке показа. */
export type EquipSlot = 'weapon' | ArmorSlot;
export const EQUIP_SLOTS: readonly EquipSlot[] = ['weapon', 'head', 'chest', 'feet', 'shield'];

/** Сумка по порядку: оружие, броня, расходники, ресурсы; внутри — от редких к обычным. */
export function sortedInventory(
  inv: ReadonlyMap<string, number>,
  items: ReadonlyMap<string, ItemDef>,
): string[] {
  const rank = (id: string): number[] => {
    const d = items.get(id);
    if (!d) return [99, 0, 0];
    return [ITEM_KINDS.indexOf(d.kind), -RARITIES.indexOf(d.rarity), -d.value];
  };
  return [...inv.keys()]
    .filter((id) => (inv.get(id) ?? 0) > 0)
    .sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return (ra[i] ?? 0) - (rb[i] ?? 0);
      return a < b ? -1 : 1;
    });
}

/** Разница со снаряжённым в скобках: «(+3)» зелёным, «(−2)» красным. */
function diffLine(key: string, value: number, cur: number | null, digits = 0): InfoLine {
  const fmt = (n: number) => n.toFixed(digits);
  let text = t(key, { n: fmt(value) });
  if (cur === null) return { text, tone: 'normal' };
  const d = Math.round((value - cur) * 10 ** digits) / 10 ** digits;
  if (d === 0) return { text, tone: 'normal' };
  text += ` (${d > 0 ? '+' : '−'}${fmt(Math.abs(d))})`;
  return { text, tone: d > 0 ? 'good' : 'bad' };
}

/** Строки описания предмета; equipped — предмет уже надет (без сравнения). */
export function itemLines(
  def: ItemDef,
  hero: HeroState,
  items: ReadonlyMap<string, ItemDef>,
  equipped: boolean,
): InfoLine[] {
  const lines: InfoLine[] = [{ text: t(`rarity.${def.rarity}`), tone: 'dim' }];
  if (def.weapon) {
    const w = def.weapon;
    const cur = equipped ? null : hero.weapon;
    lines[0] = { text: `${t(`rarity.${def.rarity}`)} · ${t(`type.${w.type}`)}`, tone: 'dim' };
    lines.push(diffLine('info.damage', w.damage, cur ? cur.damage : null));
    // Меньше перезарядка — лучше: сравниваем частоту ударов
    const cd = diffLine('info.cooldown', w.cooldown, cur ? cur.cooldown : null, 2);
    if (cd.tone !== 'normal') cd.tone = cd.tone === 'good' ? 'bad' : 'good';
    lines.push(cd);
    if (w.ammo) lines.push({ text: t('info.ammo', { name: t(`item.${w.ammo}`) }), tone: 'normal' });
  } else if (def.armor) {
    const a = def.armor;
    const curId = hero.equipped[a.slot];
    const cur = equipped ? null : curId ? (items.get(curId)?.armor?.defense ?? 0) : 0;
    lines[0] = {
      text: `${t(`rarity.${def.rarity}`)} · ${t(`slot.${a.slot}`)} · ${t(`material.${a.material}`)}`,
      tone: 'dim',
    };
    lines.push(diffLine('info.defense', a.defense, cur));
  } else if (def.use) {
    if (def.use.heal > 0)
      lines.push({
        text: t('info.heal', { n: Math.round(def.use.heal * hero.pctMul('healPct')) }),
        tone: 'normal',
      });
    const b = def.use.buff;
    if (b) lines.push({ text: t(`info.buff.${b.stat}`, { n: b.amount, s: b.duration }), tone: 'good' });
  } else if (def.kind === 'quest') {
    lines[0] = { text: t('type.quest'), tone: 'dim' };
  } else {
    lines[0] = { text: `${t(`rarity.${def.rarity}`)} · ${t('info.resource')}`, tone: 'dim' };
  }
  if (!equipped) lines.push({ text: t('info.count', { n: hero.count(def.id) }), tone: 'dim' });
  return lines;
}

/** Вкладка сумки, в которую попадает предмет. */
export function itemFilter(def: ItemDef): BagFilter {
  if (def.kind === 'weapon' || def.kind === 'armor' || def.kind === 'consumable') return def.kind;
  return 'other';
}

/** Что можно сделать с предметом из сумки. */
export function itemAction(def: ItemDef): 'equip' | 'use' | null {
  if (def.weapon || def.armor) return 'equip';
  if (def.use) return 'use';
  return null;
}

/** Строки статов героя для шапки инвентаря. */
export function heroStatLines(hero: HeroState): string[] {
  return [
    t('inv.stat.attack', { n: hero.attackPower() }),
    t('inv.stat.defense', { n: hero.armorValue() }),
    t('inv.stat.hp', { n: hero.maxHp }),
    t('inv.stat.speed', { n: hero.attackCooldown().toFixed(2) }),
  ];
}
