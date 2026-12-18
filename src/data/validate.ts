import { PALETTE, type PaletteKey } from '../art/palette';
import { Biome } from '../world/biomes';
import {
  ARMOR_SLOTS,
  BUFF_STATS,
  ITEM_KINDS,
  ITEM_SHAPES,
  MATERIALS,
  MOB_AI,
  MOB_SHAPES,
  MOB_WEAPONS,
  PERK_STATS,
  NPC_ROLES,
  BOSS_ATTACKS,
  SHARDS,
  QUEST_TYPES,
  DIALOG_ACTIONS,
  PROJECTILE_KINDS,
  RARITIES,
  WEAPON_TYPES,
  type ArmorStats,
  type BiomeName,
  type GameData,
  type ItemDef,
  type LootTable,
  type MobDef,
  type MobSprite,
  type NpcDef,
  type Dialogue,
  type DialogNode,
  type BossDef,
  type QuestDef,
  type PerkDef,
  type WeaponStats,
} from './types';

// Проверка JSON-данных при загрузке. Ошибка содержит путь до плохого поля.

type Obj = Record<string, unknown>;

function fail(path: string, msg: string): never {
  throw new Error(`data ${path}: ${msg}`);
}

function obj(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, 'ожидается объект');
  return v as Obj;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, 'ожидается массив');
  return v;
}

function str(v: unknown, path: string): string {
  if (typeof v !== 'string' || v.length === 0) fail(path, 'ожидается непустая строка');
  return v;
}

function num(v: unknown, path: string, min = -Infinity, max = Infinity): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'ожидается число');
  if (v < min || v > max) fail(path, `число вне диапазона [${min}, ${max}]`);
  return v;
}

function int(v: unknown, path: string, min = -Infinity, max = Infinity): number {
  const n = num(v, path, min, max);
  if (!Number.isInteger(n)) fail(path, 'ожидается целое');
  return n;
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') fail(path, 'ожидается true/false');
  return v;
}

function oneOf<T extends string>(v: unknown, list: readonly T[], path: string): T {
  if (typeof v !== 'string' || !(list as readonly string[]).includes(v))
    fail(path, `ожидается одно из: ${list.join(', ')}`);
  return v as T;
}

function color(v: unknown, path: string): PaletteKey {
  if (typeof v !== 'string' || !(v in PALETTE)) fail(path, `нет цвета «${String(v)}» в палитре`);
  return v as PaletteKey;
}

function range(v: unknown, path: string, min = 0): [number, number] {
  const a = arr(v, path);
  if (a.length !== 2) fail(path, 'ожидается [мин, макс]');
  const lo = int(a[0], `${path}[0]`, min);
  const hi = int(a[1], `${path}[1]`, lo);
  return [lo, hi];
}

function version(root: Obj, path: string): void {
  int(root.version, `${path}.version`, 1);
}

const BIOME_NAMES = Object.keys(Biome) as BiomeName[];

function parseWeapon(v: unknown, p: string): WeaponStats {
  const o = obj(v, p);
  const w: WeaponStats = {
    type: oneOf(o.type, WEAPON_TYPES, `${p}.type`),
    damage: num(o.damage, `${p}.damage`, 1),
    range: num(o.range, `${p}.range`, 4),
    cooldown: num(o.cooldown, `${p}.cooldown`, 0.05),
    arc: num(o.arc, `${p}.arc`, 0, 360),
  };
  if (o.projectile !== undefined) w.projectile = oneOf(o.projectile, PROJECTILE_KINDS, `${p}.projectile`);
  if (o.projectileSpeed !== undefined) w.projectileSpeed = num(o.projectileSpeed, `${p}.projectileSpeed`, 10);
  if (o.ammo !== undefined) w.ammo = str(o.ammo, `${p}.ammo`);
  if (w.type !== 'melee' && (!w.projectile || !w.projectileSpeed))
    fail(p, 'у дальнего оружия нужны projectile и projectileSpeed');
  if (w.type === 'melee' && w.arc <= 0) fail(`${p}.arc`, 'у оружия ближнего боя нужен сектор');
  return w;
}

function parseArmor(v: unknown, p: string): ArmorStats {
  const o = obj(v, p);
  return {
    slot: oneOf(o.slot, ARMOR_SLOTS, `${p}.slot`),
    material: oneOf(o.material, MATERIALS, `${p}.material`),
    defense: int(o.defense, `${p}.defense`, 0),
  };
}

export function parseItems(raw: unknown): Map<string, ItemDef> {
  const root = obj(raw, 'items');
  version(root, 'items');
  const out = new Map<string, ItemDef>();
  arr(root.items, 'items.items').forEach((v, i) => {
    const o = obj(v, `items[${i}]`);
    const id = str(o.id, `items[${i}].id`);
    const p = `items.${id}`;
    if (out.has(id)) fail(p, 'повтор id');
    const icon = obj(o.icon, `${p}.icon`);
    const colors = arr(icon.colors, `${p}.icon.colors`);
    if (colors.length !== 3) fail(`${p}.icon.colors`, 'нужно 3 цвета');
    const kind = oneOf(o.kind, ITEM_KINDS, `${p}.kind`);
    const item: ItemDef = {
      id,
      kind,
      rarity: oneOf(o.rarity, RARITIES, `${p}.rarity`),
      value: int(o.value, `${p}.value`, 0),
      stack: o.stack === undefined ? 1 : int(o.stack, `${p}.stack`, 1, 999),
      icon: {
        shape: oneOf(icon.shape, ITEM_SHAPES, `${p}.icon.shape`),
        colors: [
          color(colors[0], `${p}.icon.colors[0]`),
          color(colors[1], `${p}.icon.colors[1]`),
          color(colors[2], `${p}.icon.colors[2]`),
        ],
      },
    };
    if (kind === 'weapon') item.weapon = parseWeapon(o.weapon, `${p}.weapon`);
    if (kind === 'armor') item.armor = parseArmor(o.armor, `${p}.armor`);
    if (kind === 'consumable') {
      const u = obj(o.use, `${p}.use`);
      item.use = { heal: u.heal === undefined ? 0 : int(u.heal, `${p}.use.heal`, 0) };
      if (u.buff !== undefined) {
        const b = obj(u.buff, `${p}.use.buff`);
        item.use.buff = {
          stat: oneOf(b.stat, BUFF_STATS, `${p}.use.buff.stat`),
          amount: num(b.amount, `${p}.use.buff.amount`, 1),
          duration: num(b.duration, `${p}.use.buff.duration`, 1, 600),
        };
      }
      if (item.use.heal <= 0 && !item.use.buff) fail(`${p}.use`, 'нужно лечение или усиление');
    }
    if ((kind === 'weapon' || kind === 'armor') && item.stack !== 1)
      fail(`${p}.stack`, 'снаряжение не стакается');
    out.set(id, item);
  });
  // Боеприпасы должны существовать
  for (const it of out.values())
    if (it.weapon?.ammo && !out.has(it.weapon.ammo))
      fail(`items.${it.id}.weapon.ammo`, `нет предмета ${it.weapon.ammo}`);
  return out;
}

function parseSprite(v: unknown, p: string): MobSprite {
  const sp = obj(v, p);
  const c = obj(sp.colors, `${p}.colors`);
  const main = color(c.main, `${p}.colors.main`);
  const shade = color(c.shade, `${p}.colors.shade`);
  const size = int(sp.size, `${p}.size`);
  if (size !== 16 && size !== 24 && size !== 32) fail(`${p}.size`, 'размер 16, 24 или 32');
  return {
    shape: oneOf(sp.shape, MOB_SHAPES, `${p}.shape`),
    size,
    crown: sp.crown === undefined ? false : bool(sp.crown, `${p}.crown`),
    weapon: oneOf(sp.weapon, MOB_WEAPONS, `${p}.weapon`),
    colors: {
      main,
      shade,
      accent: color(c.accent, `${p}.colors.accent`),
      eye: color(c.eye, `${p}.colors.eye`),
      cloth: c.cloth === undefined ? main : color(c.cloth, `${p}.colors.cloth`),
      clothShade: c.clothShade === undefined ? shade : color(c.clothShade, `${p}.colors.clothShade`),
    },
  };
}

export function parseMobs(raw: unknown): Map<string, MobDef> {
  const root = obj(raw, 'mobs');
  version(root, 'mobs');
  const out = new Map<string, MobDef>();
  arr(root.mobs, 'mobs.mobs').forEach((v, i) => {
    const o = obj(v, `mobs[${i}]`);
    const id = str(o.id, `mobs[${i}].id`);
    const p = `mobs.${id}`;
    if (out.has(id)) fail(p, 'повтор id');
    const ai = oneOf(o.ai, MOB_AI, `${p}.ai`);
    const mob: MobDef = {
      id,
      hp: int(o.hp, `${p}.hp`, 1),
      level: int(o.level, `${p}.level`, 1),
      damage: int(o.damage, `${p}.damage`, 1),
      armor: int(o.armor, `${p}.armor`, 0),
      speed: num(o.speed, `${p}.speed`, 1, 300),
      xp: int(o.xp, `${p}.xp`, 0),
      ai,
      aggro: num(o.aggro, `${p}.aggro`, 8),
      reach: num(o.reach, `${p}.reach`, 4),
      keepAway: o.keepAway === undefined ? 0 : num(o.keepAway, `${p}.keepAway`, 0),
      cooldown: num(o.cooldown, `${p}.cooldown`, 0.1),
      windup: num(o.windup, `${p}.windup`, 0),
      flee: num(o.flee, `${p}.flee`, 0, 0.9),
      pack: range(o.pack, `${p}.pack`, 1),
      packAlert: bool(o.packAlert, `${p}.packAlert`),
      biomes: arr(o.biomes, `${p}.biomes`).map((b, j) => oneOf(b, BIOME_NAMES, `${p}.biomes[${j}]`)),
      weight: num(o.weight, `${p}.weight`, 0),
      loot: str(o.loot, `${p}.loot`),
      sprite: parseSprite(o.sprite, `${p}.sprite`),
    };
    if (o.projectile !== undefined) {
      const pr = obj(o.projectile, `${p}.projectile`);
      mob.projectile = {
        kind: oneOf(pr.kind, PROJECTILE_KINDS, `${p}.projectile.kind`),
        speed: num(pr.speed, `${p}.projectile.speed`, 10),
      };
    }
    if (ai === 'ranged' && !mob.projectile) fail(p, 'стрелку нужен projectile');
    if (mob.keepAway >= mob.reach && ai === 'ranged') fail(`${p}.keepAway`, 'должен быть меньше reach');
    out.set(id, mob);
  });
  return out;
}

export function parseLoot(raw: unknown): Map<string, LootTable> {
  const root = obj(raw, 'loot');
  version(root, 'loot');
  const tables = obj(root.tables, 'loot.tables');
  const out = new Map<string, LootTable>();
  for (const [id, v] of Object.entries(tables)) {
    const p = `loot.${id}`;
    const o = obj(v, p);
    out.set(id, {
      gold: range(o.gold, `${p}.gold`),
      drops: arr(o.drops, `${p}.drops`).map((d, i) => {
        const q = obj(d, `${p}.drops[${i}]`);
        return {
          item: str(q.item, `${p}.drops[${i}].item`),
          chance: num(q.chance, `${p}.drops[${i}].chance`, 0, 1),
          count: range(q.count, `${p}.drops[${i}].count`, 1),
        };
      }),
    });
  }
  return out;
}

/** Полная проверка с перекрёстными ссылками (лут → предметы, мобы → лут). */
export function parsePerks(raw: unknown): Map<string, PerkDef> {
  const root = obj(raw, 'perks');
  version(root, 'perks');
  const out = new Map<string, PerkDef>();
  arr(root.perks, 'perks.perks').forEach((v, i) => {
    const o = obj(v, `perks[${i}]`);
    const id = str(o.id, `perks[${i}].id`);
    const p = `perks.${id}`;
    if (out.has(id)) fail(p, 'повтор id');
    const eff = obj(o.effects, `${p}.effects`);
    const effects: PerkDef['effects'] = {};
    for (const [k, val] of Object.entries(eff)) {
      const stat = oneOf(k, PERK_STATS, `${p}.effects.${k}`);
      effects[stat] = num(val, `${p}.effects.${k}`, 0.01);
    }
    if (Object.keys(effects).length === 0) fail(`${p}.effects`, 'нужен хотя бы один эффект');
    out.set(id, {
      id,
      icon: str(o.icon, `${p}.icon`),
      maxRank: int(o.maxRank, `${p}.maxRank`, 1, 10),
      effects,
    });
  });
  return out;
}

export function parseNpcs(raw: unknown): Map<string, NpcDef> {
  const root = obj(raw, 'npcs');
  version(root, 'npcs');
  const out = new Map<string, NpcDef>();
  arr(root.npcs, 'npcs.npcs').forEach((v, i) => {
    const o = obj(v, `npcs[${i}]`);
    const id = str(o.id, `npcs[${i}].id`);
    const p = `npcs.${id}`;
    if (out.has(id)) fail(p, 'повтор id');
    out.set(id, {
      id,
      role: oneOf(o.role, NPC_ROLES, `${p}.role`),
      dialogue: str(o.dialogue, `${p}.dialogue`),
      sprite: parseSprite(o.sprite, `${p}.sprite`),
      stock:
        o.stock === undefined ? [] : arr(o.stock, `${p}.stock`).map((s, j) => str(s, `${p}.stock[${j}]`)),
    });
  });
  return out;
}

export function parseDialogues(raw: unknown): Map<string, Dialogue> {
  const root = obj(raw, 'dialogues');
  version(root, 'dialogues');
  const out = new Map<string, Dialogue>();
  for (const [id, dv] of Object.entries(obj(root.dialogues, 'dialogues.dialogues'))) {
    const p = `dialogues.${id}`;
    const d = obj(dv, p);
    const nodes: Record<string, DialogNode> = {};
    for (const [nid, nv] of Object.entries(obj(d.nodes, `${p}.nodes`))) {
      const np = `${p}.nodes.${nid}`;
      const n = obj(nv, np);
      const text = arr(n.text, `${np}.text`).map((t, j) => str(t, `${np}.text[${j}]`));
      if (text.length === 0) fail(`${np}.text`, 'нужна хотя бы одна реплика');
      const options = arr(n.options, `${np}.options`).map((ov, j) => {
        const op = `${np}.options[${j}]`;
        const o = obj(ov, op);
        const opt: DialogNode['options'][number] = { text: str(o.text, `${op}.text`) };
        if (o.next !== undefined) opt.next = str(o.next, `${op}.next`);
        if (o.action !== undefined) opt.action = oneOf(o.action, DIALOG_ACTIONS, `${op}.action`);
        if (!opt.next && !opt.action) fail(op, 'нужен next или action');
        return opt;
      });
      if (options.length === 0 || options.length > 3) fail(`${np}.options`, 'от 1 до 3 вариантов');
      nodes[nid] = { text, options };
    }
    const start = str(d.start, `${p}.start`);
    if (!nodes[start]) fail(`${p}.start`, `нет узла ${start}`);
    for (const [nid, n] of Object.entries(nodes))
      n.options.forEach((o, j) => {
        if (o.next && !nodes[o.next]) fail(`${p}.nodes.${nid}.options[${j}].next`, `нет узла ${o.next}`);
      });
    out.set(id, { id, start, nodes });
  }
  return out;
}

export function parseBosses(raw: unknown): Map<string, BossDef> {
  const root = obj(raw, 'bosses');
  version(root, 'bosses');
  const out = new Map<string, BossDef>();
  arr(root.bosses, 'bosses.bosses').forEach((v, i) => {
    const o = obj(v, `bosses[${i}]`);
    const id = str(o.id, `bosses[${i}].id`);
    const p = `bosses.${id}`;
    const phases = arr(o.phases, `${p}.phases`).map((pv, j) => {
      const pp = `${p}.phases[${j}]`;
      const ph = obj(pv, pp);
      return {
        hp: num(ph.hp, `${pp}.hp`, 0, 1),
        speed: num(ph.speed, `${pp}.speed`, 0.1, 4),
        attacks: arr(ph.attacks, `${pp}.attacks`).map((av, k) => {
          const ap = `${pp}.attacks[${k}]`;
          const a = obj(av, ap);
          const atk: BossDef['phases'][number]['attacks'][number] = {
            kind: oneOf(a.kind, BOSS_ATTACKS, `${ap}.kind`),
            windup: num(a.windup, `${ap}.windup`, 0.2, 4),
            cooldown: num(a.cooldown, `${ap}.cooldown`, 0.2, 10),
            damage: a.damage === undefined ? 0 : int(a.damage, `${ap}.damage`, 0),
            radius: a.radius === undefined ? 24 : num(a.radius, `${ap}.radius`, 4, 200),
            count: a.count === undefined ? 1 : int(a.count, `${ap}.count`, 1),
            length: a.length === undefined ? 0 : num(a.length, `${ap}.length`, 0, 400),
          };
          if (a.projectile !== undefined)
            atk.projectile = oneOf(a.projectile, PROJECTILE_KINDS, `${ap}.projectile`);
          if (a.mob !== undefined) atk.mob = str(a.mob, `${ap}.mob`);
          if (atk.kind === 'ring' && !atk.projectile) fail(ap, 'веер без projectile');
          if (atk.kind === 'summon' && !atk.mob) fail(ap, 'призыв без mob');
          if (atk.kind === 'charge' && atk.length <= 0) fail(ap, 'рывку нужна length');
          return atk;
        }),
      };
    });
    if (phases.length < 2 || phases.length > 3) fail(`${p}.phases`, 'у босса 2–3 фазы');
    if (phases[0]?.hp !== 1) fail(`${p}.phases[0].hp`, 'первая фаза с полного здоровья (1)');
    out.set(id, {
      id,
      mob: str(o.mob, `${p}.mob`),
      shard: o.shard === null ? null : oneOf(o.shard, SHARDS, `${p}.shard`),
      phases,
    });
  });
  return out;
}

export function parseQuests(raw: unknown): Map<string, QuestDef> {
  const root = obj(raw, 'quests');
  version(root, 'quests');
  const out = new Map<string, QuestDef>();
  arr(root.quests, 'quests.quests').forEach((v, i) => {
    const o = obj(v, `quests[${i}]`);
    const id = str(o.id, `quests[${i}].id`);
    const p = `quests.${id}`;
    const rw = obj(o.reward, `${p}.reward`);
    const q: QuestDef = {
      id,
      type: oneOf(o.type, QUEST_TYPES, `${p}.type`),
      count: o.count === undefined ? 1 : int(o.count, `${p}.count`, 1),
      reward: { gold: int(rw.gold, `${p}.reward.gold`, 0), xp: int(rw.xp, `${p}.reward.xp`, 0) },
    };
    if (rw.item !== undefined) q.reward.item = str(rw.item, `${p}.reward.item`);
    if (o.item !== undefined) q.item = str(o.item, `${p}.item`);
    if (o.mobs !== undefined) q.mobs = arr(o.mobs, `${p}.mobs`).map((m, j) => str(m, `${p}.mobs[${j}]`));
    if ((q.type === 'fetch' || q.type === 'retrieve' || q.type === 'deliver') && !q.item)
      fail(p, 'нужен item');
    if (q.type === 'kill' && !q.mobs?.length) fail(p, 'нужны mobs');
    out.set(id, q);
  });
  return out;
}

export interface RawData {
  items: unknown;
  mobs: unknown;
  loot: unknown;
  perks: unknown;
  npcs: unknown;
  dialogues: unknown;
  bosses: unknown;
  quests: unknown;
}

export function parseGameData(raw: RawData): GameData {
  const data: GameData = {
    items: parseItems(raw.items),
    mobs: parseMobs(raw.mobs),
    loot: parseLoot(raw.loot),
    perks: parsePerks(raw.perks),
    npcs: parseNpcs(raw.npcs),
    dialogues: parseDialogues(raw.dialogues),
    bosses: parseBosses(raw.bosses),
    quests: parseQuests(raw.quests),
  };
  for (const b of data.bosses.values()) {
    if (!data.mobs.has(b.mob)) fail(`bosses.${b.id}.mob`, `нет моба ${b.mob}`);
    for (const ph of b.phases)
      for (const a of ph.attacks)
        if (a.mob && !data.mobs.has(a.mob)) fail(`bosses.${b.id}`, `нет моба ${a.mob}`);
  }
  for (const q of data.quests.values()) {
    for (const id of [q.item, q.reward.item])
      if (id && !data.items.has(id)) fail(`quests.${q.id}`, `нет предмета ${id}`);
    for (const m of q.mobs ?? []) if (!data.mobs.has(m)) fail(`quests.${q.id}`, `нет моба ${m}`);
  }
  for (const n of data.npcs.values()) {
    if (!data.dialogues.has(n.dialogue)) fail(`npcs.${n.id}.dialogue`, `нет диалога ${n.dialogue}`);
    n.stock.forEach((id, j) => {
      if (!data.items.has(id)) fail(`npcs.${n.id}.stock[${j}]`, `нет предмета ${id}`);
    });
  }
  for (const r of NPC_ROLES)
    if (![...data.npcs.values()].some((n) => n.role === r)) fail('npcs', `нет жителя с ролью ${r}`);
  for (const pk of data.perks.values())
    if (!data.items.has(pk.icon)) fail(`perks.${pk.id}.icon`, `нет предмета ${pk.icon}`);
  for (const [id, t] of data.loot)
    t.drops.forEach((d, i) => {
      if (!data.items.has(d.item)) fail(`loot.${id}.drops[${i}].item`, `нет предмета ${d.item}`);
    });
  for (const m of data.mobs.values())
    if (!data.loot.has(m.loot)) fail(`mobs.${m.id}.loot`, `нет таблицы ${m.loot}`);
  return data;
}
