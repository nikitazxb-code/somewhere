import type { PaletteKey } from '../art/palette';
import type { Biome } from '../world/biomes';

// Типы игровых данных из data/*.json. Проверяются при загрузке (validate.ts).

export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

export const ITEM_KINDS = ['weapon', 'armor', 'consumable', 'resource', 'quest'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_SHAPES = [
  'dagger',
  'sword',
  'axe',
  'spear',
  'mace',
  'bow',
  'crossbow',
  'staff',
  'helmet',
  'chest',
  'boots',
  'shield',
  'potion',
  'bread',
  'meat',
  'arrows',
  'key',
  'log',
  'lump',
  'hide',
  'herb',
  'bone',
  'letter',
  'ring',
  'shard',
  'hammer',
  'pickaxe',
  'scythe',
  'hat',
  'apple',
  'berries',
  'cheese',
  'mushroom',
  'fish',
  'pie',
  'gem',
  'coin',
  'idol',
  'silk',
  'claw',
  'shell',
  'pearl',
] as const;
export type ItemShape = (typeof ITEM_SHAPES)[number];

export const WEAPON_TYPES = ['melee', 'ranged', 'magic'] as const;
export type WeaponType = (typeof WEAPON_TYPES)[number];

export const PROJECTILE_KINDS = ['arrow', 'fireball', 'spit', 'frost'] as const;
export type ProjectileKind = (typeof PROJECTILE_KINDS)[number];

export const ARMOR_SLOTS = ['head', 'chest', 'feet', 'shield'] as const;
export type ArmorSlot = (typeof ARMOR_SLOTS)[number];

export const MATERIALS = ['cloth', 'leather', 'iron', 'steel'] as const;
export type Material = (typeof MATERIALS)[number];

export interface WeaponStats {
  type: WeaponType;
  damage: number;
  /** Дальность: досягаемость удара или дальность полёта снаряда (пиксели мира). */
  range: number;
  /** Пауза между ударами, с. */
  cooldown: number;
  /** Ширина сектора удара в градусах (ближний бой). */
  arc: number;
  projectile?: ProjectileKind;
  projectileSpeed?: number;
  /** Расходуемые боеприпасы (id предмета). */
  ammo?: string;
}

export interface ArmorStats {
  slot: ArmorSlot;
  material: Material;
  defense: number;
}

export interface ItemDef {
  id: string;
  kind: ItemKind;
  rarity: Rarity;
  value: number;
  stack: number;
  icon: { shape: ItemShape; colors: [PaletteKey, PaletteKey, PaletteKey] };
  weapon?: WeaponStats;
  armor?: ArmorStats;
  use?: ItemUse;
}

/** Стат временного усиления от эликсира. */
export const BUFF_STATS = ['damage', 'armor', 'speedPct'] as const;
export type BuffStat = (typeof BUFF_STATS)[number];

export interface BuffDef {
  stat: BuffStat;
  amount: number;
  /** Длительность, с. */
  duration: number;
}

export interface ItemUse {
  heal: number;
  buff?: BuffDef;
}

export const MOB_SHAPES = ['beast', 'humanoid', 'spider', 'blob', 'toad', 'bat', 'treant', 'wraith'] as const;
export type MobShape = (typeof MOB_SHAPES)[number];

export const MOB_WEAPONS = ['none', 'sword', 'club', 'axe', 'bow', 'staff'] as const;
export type MobWeapon = (typeof MOB_WEAPONS)[number];

export const MOB_AI = ['melee', 'ranged'] as const;
export type MobAi = (typeof MOB_AI)[number];

export type BiomeName = keyof typeof Biome;

export interface MobSprite {
  shape: MobShape;
  size: 16 | 24 | 32;
  weapon: MobWeapon;
  /** Корона (боссы). */
  crown?: boolean;
  colors: {
    main: PaletteKey;
    shade: PaletteKey;
    accent: PaletteKey;
    eye: PaletteKey;
    cloth: PaletteKey;
    clothShade: PaletteKey;
  };
}

export interface MobDef {
  id: string;
  hp: number;
  /** Уровень для подписи над врагом (на бой не влияет). */
  level: number;
  damage: number;
  armor: number;
  /** Скорость, пикселей мира в секунду. */
  speed: number;
  xp: number;
  ai: MobAi;
  /** Радиус, на котором моб замечает героя. */
  aggro: number;
  /** Дистанция атаки (у стрелков дальность выстрела). */
  reach: number;
  /** Стрелок держится не ближе этой дистанции. */
  keepAway: number;
  cooldown: number;
  /** Замах перед ударом (телеграф), с. */
  windup: number;
  /** Доля здоровья, при которой моб отступает (0 — никогда). */
  flee: number;
  projectile?: { kind: ProjectileKind; speed: number };
  pack: [number, number];
  /** Нападение одного поднимает всю стаю. */
  packAlert: boolean;
  biomes: BiomeName[];
  weight: number;
  loot: string;
  sprite: MobSprite;
}

export interface LootDrop {
  item: string;
  chance: number;
  count: [number, number];
}

export interface LootTable {
  gold: [number, number];
  drops: LootDrop[];
}

export interface GameData {
  items: Map<string, ItemDef>;
  mobs: Map<string, MobDef>;
  loot: Map<string, LootTable>;
  perks: Map<string, PerkDef>;
  npcs: Map<string, NpcDef>;
  bosses: Map<string, BossDef>;
  quests: Map<string, QuestDef>;
  dialogues: Map<string, Dialogue>;
}

export const PERK_STATS = [
  'maxHp',
  'damage',
  'armor',
  'speedPct',
  'maxStamina',
  'staminaRegenPct',
  'attackSpeedPct',
  'goldPct',
  'healPct',
  'healOnKill',
  'xpPct',
] as const;
export type PerkStat = (typeof PERK_STATS)[number];

/** Перк: прибавка к статам за каждый ранг. Название и описание в i18n: perk.<id>.name/desc. */
export interface PerkDef {
  id: string;
  /** Иконка: id предмета, чья картинка используется. */
  icon: string;
  maxRank: number;
  effects: Partial<Record<PerkStat, number>>;
}

export const NPC_ROLES = ['elder', 'trader', 'innkeeper', 'villager', 'mentor', 'lost', 'adman'] as const;
export type NpcRoleId = (typeof NPC_ROLES)[number];

/** Житель: имя в i18n npc.<id>, внешний вид как у гуманоида-моба. */
export interface NpcDef {
  id: string;
  role: NpcRoleId;
  dialogue: string;
  sprite: MobSprite;
  /** Товары торговца (id предметов). */
  stock: string[];
}

/** Действия реплик: торговля, отдых в трактире, закрыть разговор, костёр и реклама. */
export const DIALOG_ACTIONS = [
  'trade',
  'rest',
  'close',
  'quest',
  'campfire',
  'adBlessing',
  'adGold',
] as const;
export type DialogAction = (typeof DIALOG_ACTIONS)[number];

export interface DialogOption {
  /** Ключ i18n текста варианта. */
  text: string;
  next?: string;
  action?: DialogAction;
}

export interface DialogNode {
  /** Ключи i18n: жителю достаётся одна реплика из списка. */
  text: string[];
  options: DialogOption[];
}

export interface Dialogue {
  id: string;
  start: string;
  nodes: Record<string, DialogNode>;
}

/** Приёмы боссов: зона вокруг себя, зоны у героя, рывок по линии, веер снарядов, призыв. */
export const BOSS_ATTACKS = ['slam', 'target', 'charge', 'ring', 'summon'] as const;
export type BossAttackKind = (typeof BOSS_ATTACKS)[number];

export interface BossAttack {
  kind: BossAttackKind;
  /** Телеграф перед ударом, с. */
  windup: number;
  /** Пауза после приёма, с. */
  cooldown: number;
  damage: number;
  /** Радиус зоны (slam, target) или ширина линии (charge), пиксели. */
  radius: number;
  /** Сколько зон, снарядов или призванных. */
  count: number;
  /** Длина рывка, пиксели. */
  length: number;
  projectile?: ProjectileKind;
  /** Кого призывает. */
  mob?: string;
}

export interface BossPhase {
  /** Фаза начинается, когда доля здоровья не больше этой. */
  hp: number;
  speed: number;
  attacks: BossAttack[];
}

export const SHARDS = ['forest', 'wastes', 'swamp'] as const;
export type ShardId = (typeof SHARDS)[number];

export interface BossDef {
  id: string;
  /** Моб из mobs.json (статы и спрайт). */
  mob: string;
  /** Какой осколок выпадает (у финального босса нет). */
  shard: ShardId | null;
  phases: BossPhase[];
}

/** Виды побочных поручений. */
export const QUEST_TYPES = ['fetch', 'kill', 'find', 'deliver', 'clear', 'retrieve'] as const;
export type QuestType = (typeof QUEST_TYPES)[number];

export interface QuestDef {
  id: string;
  type: QuestType;
  /** fetch — предмет и сколько; retrieve/deliver — квестовый предмет. */
  item?: string;
  count: number;
  /** kill — какие мобы засчитываются. */
  mobs?: string[];
  reward: { gold: number; xp: number; item?: string };
}
