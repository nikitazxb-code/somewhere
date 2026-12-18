import { describe, expect, it } from 'vitest';
import itemsJson from '../data/items.json';
import lootJson from '../data/loot.json';
import mobsJson from '../data/mobs.json';
import perksJson from '../data/perks.json';
import npcsJson from '../data/npcs.json';
import dialoguesJson from '../data/dialogues.json';
import bossesJson from '../data/bosses.json';
import questsJson from '../data/quests.json';
import { GAME_DATA } from '../src/data/gameData';
import { parseGameData, parseItems, parseMobs } from '../src/data/validate';
import {
  baseDamage,
  CRIT_CHANCE,
  goldAfterDeath,
  inArc,
  levelBonus,
  rollDamage,
} from '../src/systems/combat';
import { HeroState } from '../src/systems/HeroState';
import { rollLoot } from '../src/systems/loot';
import { createBrain, onHurt, think, type Perception } from '../src/systems/mobBrain';
import { dictFor, LANGS } from '../src/systems/I18n';
import { Rng } from '../src/world/rng';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('формула урона', () => {
  it('оружие + бонус уровня − броня', () => {
    expect(baseDamage({ weapon: 10, levelBonus: 4, armor: 3 })).toBe(11);
  });

  it('минимум 1 даже при огромной броне', () => {
    expect(baseDamage({ weapon: 2, levelBonus: 0, armor: 50 })).toBe(1);
    const rng = new Rng(1);
    for (let i = 0; i < 200; i++)
      expect(rollDamage({ weapon: 2, levelBonus: 0, armor: 50 }, () => rng.next()).amount).toBe(1);
  });

  it('разброс ±10% без крита', () => {
    const lo = rollDamage({ weapon: 100, levelBonus: 0, armor: 0 }, seq(0, 0.99));
    const hi = rollDamage({ weapon: 100, levelBonus: 0, armor: 0 }, seq(0.999999, 0.99));
    expect(lo).toEqual({ amount: 90, crit: false });
    expect(hi).toEqual({ amount: 110, crit: false });
  });

  it('крит x1.5 с шансом около 5%', () => {
    expect(rollDamage({ weapon: 20, levelBonus: 0, armor: 0 }, seq(0.5, 0.01))).toEqual({
      amount: 30,
      crit: true,
    });
    const rng = new Rng(42);
    let crits = 0;
    const N = 20000;
    for (let i = 0; i < N; i++)
      if (rollDamage({ weapon: 10, levelBonus: 0, armor: 0 }, () => rng.next()).crit) crits++;
    expect(crits / N).toBeGreaterThan(CRIT_CHANCE - 0.01);
    expect(crits / N).toBeLessThan(CRIT_CHANCE + 0.01);
  });

  it('урон всегда в пределах разброса и крита', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 2000; i++) {
      const r = rollDamage({ weapon: 12, levelBonus: 2, armor: 3 }, () => rng.next());
      expect(r.amount).toBeGreaterThanOrEqual(Math.round(14 * 0.9 - 3));
      expect(r.amount).toBeLessThanOrEqual(Math.round(14 * 1.1 * 1.5 - 3));
    }
  });

  it('бонус уровня и потеря золота при смерти', () => {
    expect(levelBonus(1)).toBe(0);
    expect(levelBonus(5)).toBe(8);
    expect(goldAfterDeath(100)).toBe(75);
    expect(goldAfterDeath(3)).toBe(3);
    expect(goldAfterDeath(0)).toBe(0);
  });

  it('сектор удара', () => {
    expect(inArc(10, 0, 1, 0, 20, 90)).toBe(true);
    expect(inArc(25, 0, 1, 0, 20, 90)).toBe(false);
    expect(inArc(0, 10, 1, 0, 20, 90)).toBe(false);
    expect(inArc(7, 7, 1, 0, 20, 90)).toBe(true);
    expect(inArc(-10, 0, 1, 0, 20, 90)).toBe(false);
  });
});

/** Подменный источник случайности: значения по кругу. */
function seq(...vals: number[]): () => number {
  let i = 0;
  return () => vals[i++ % vals.length] as number;
}

describe('игровые данные', () => {
  it('реальные данные проходят проверку', () => {
    expect(GAME_DATA.items.size).toBeGreaterThanOrEqual(30);
    expect(GAME_DATA.mobs.size).toBeGreaterThanOrEqual(12);
  });

  it('все виды оружия, брони и материалов из ТЗ есть', () => {
    const shapes = new Set([...GAME_DATA.items.values()].map((i) => i.icon.shape));
    for (const s of ['dagger', 'sword', 'axe', 'spear', 'mace', 'bow', 'crossbow', 'staff'])
      expect(shapes.has(s as never)).toBe(true);
    const slots = new Set([...GAME_DATA.items.values()].flatMap((i) => (i.armor ? [i.armor.slot] : [])));
    expect([...slots].sort()).toEqual(['chest', 'feet', 'head', 'shield']);
    const mats = new Set([...GAME_DATA.items.values()].flatMap((i) => (i.armor ? [i.armor.material] : [])));
    expect([...mats].sort()).toEqual(['cloth', 'iron', 'leather', 'steel']);
    const rar = new Set([...GAME_DATA.items.values()].map((i) => i.rarity));
    expect(rar.size).toBe(4);
  });

  it('у каждого моба вне подземелий есть биомы', () => {
    const surface = [...GAME_DATA.mobs.values()].filter((m) => m.biomes.length > 0);
    expect(surface.length).toBeGreaterThanOrEqual(12);
  });

  it('у предметов и мобов есть названия на обоих языках', () => {
    for (const lang of LANGS) {
      const d = dictFor(lang);
      for (const id of GAME_DATA.items.keys()) expect(d[`item.${id}`], `${lang} item.${id}`).toBeTruthy();
      for (const id of GAME_DATA.mobs.keys()) expect(d[`mob.${id}`], `${lang} mob.${id}`).toBeTruthy();
    }
  });

  it('ошибки в данных ловятся с путём до поля', () => {
    const items = clone(itemsJson) as { items: Record<string, unknown>[] };
    (items.items[0] as { rarity: string }).rarity = 'epic';
    expect(() => parseItems(items)).toThrow(/rarity/);

    const mobs = clone(mobsJson) as { mobs: { sprite: { colors: { main: string } } }[] };
    (mobs.mobs[0] as { sprite: { colors: { main: string } } }).sprite.colors.main = 'neon';
    expect(() => parseMobs(mobs)).toThrow(/neon/);

    const loot = clone(lootJson) as { tables: Record<string, { drops: { item: string }[] }> };
    (loot.tables.wolf as { drops: { item: string }[] }).drops[0] = { item: 'nothing' } as { item: string };
    expect(() =>
      parseGameData({
        items: itemsJson,
        mobs: mobsJson,
        loot,
        perks: perksJson,
        npcs: npcsJson,
        dialogues: dialoguesJson,
        bosses: bossesJson,
        quests: questsJson,
      }),
    ).toThrow();

    const loot2 = clone(lootJson) as { tables: Record<string, { drops: { item: string }[] }> };
    (loot2.tables.wolf as { drops: { item: string; chance: number; count: number[] }[] }).drops[0] = {
      item: 'nothing',
      chance: 0.5,
      count: [1, 1],
    };
    expect(() =>
      parseGameData({
        items: itemsJson,
        mobs: mobsJson,
        loot: loot2,
        perks: perksJson,
        npcs: npcsJson,
        dialogues: dialoguesJson,
        bosses: bossesJson,
        quests: questsJson,
      }),
    ).toThrow(/nothing/);
  });
});

describe('лут', () => {
  it('шанс 1 даёт предмет, 0 — нет; золото в диапазоне', () => {
    const table = {
      gold: [2, 5] as [number, number],
      drops: [
        { item: 'hide', chance: 1, count: [2, 2] as [number, number] },
        { item: 'meat', chance: 0, count: [1, 1] as [number, number] },
      ],
    };
    const rng = new Rng(3);
    for (let i = 0; i < 100; i++) {
      const r = rollLoot(table, () => rng.next());
      expect(r.items).toEqual([{ id: 'hide', count: 2 }]);
      expect(r.gold).toBeGreaterThanOrEqual(2);
      expect(r.gold).toBeLessThanOrEqual(5);
    }
  });
});

describe('состояние героя', () => {
  it('урон, смерть, восстановление', () => {
    const h = new HeroState();
    expect(h.takeDamage(30)).toBe(false);
    expect(h.hp).toBe(70);
    expect(h.takeDamage(500)).toBe(true);
    expect(h.alive).toBe(false);
    h.restore();
    expect(h.hp).toBe(h.maxHp);
  });

  it('усиление за рекламу прибавляет урон и заканчивается по времени', () => {
    const h = new HeroState();
    const base = h.damageBonus();
    h.addBuff('ad_blessing', 'damage', 6, 10);
    h.addBuff('ad_blessing', 'damage', 6, 10);
    expect(h.damageBonus()).toBe(base + 6);
    expect(h.tickBuffs(11)).toEqual(['ad_blessing']);
    expect(h.damageBonus()).toBe(base);
  });

  it('экипировка меняет оружие и броню, старое возвращается в сумку', () => {
    const h = new HeroState();
    h.addItem('sword_iron');
    expect(h.equip('sword_iron')).toBe(true);
    expect(h.weaponId).toBe('sword_iron');
    expect(h.count('sword_old')).toBe(1);
    h.addItem('cap_leather');
    h.addItem('helm_iron');
    h.equip('cap_leather');
    h.equip('helm_iron');
    expect(h.armorValue()).toBe(3);
    expect(h.count('cap_leather')).toBe(1);
    expect(h.equip('nothing')).toBe(false);
  });
});

describe('ИИ моба', () => {
  const wolf = GAME_DATA.mobs.get('wolf');
  const archer = GAME_DATA.mobs.get('skeleton_archer');
  if (!wolf || !archer) throw new Error('нет данных');
  const rand = seq(0.3, 0.7);
  const per = (
    self: { x: number; y: number },
    target: { x: number; y: number } | null,
    hp = 1,
  ): Perception => ({
    self,
    target,
    hpRatio: hp,
    dt: 0.1,
    blocked: false,
  });

  it('замечает героя в радиусе и идёт к нему', () => {
    const b = createBrain({ x: 0, y: 0 });
    const out = think(b, wolf, per({ x: 0, y: 0 }, { x: 60, y: 0 }), rand);
    expect(b.mode).toBe('chase');
    expect(out.move.x).toBeGreaterThan(0.9);
  });

  it('не видит героя за пределами радиуса', () => {
    const b = createBrain({ x: 0, y: 0 });
    think(b, wolf, per({ x: 0, y: 0 }, { x: wolf.aggro + 50, y: 0 }), rand);
    expect(b.mode).not.toBe('chase');
  });

  it('ранение поднимает в бой издалека', () => {
    const b = createBrain({ x: 0, y: 0 });
    onHurt(b);
    think(b, wolf, per({ x: 0, y: 0 }, { x: wolf.aggro + 50, y: 0 }), rand);
    expect(b.mode).toBe('chase');
  });

  it('вблизи замахивается, потом бьёт ровно один раз', () => {
    const b = createBrain({ x: 0, y: 0 });
    b.mode = 'chase';
    let strikes = 0;
    let windups = 0;
    for (let i = 0; i < 12; i++) {
      const o = think(b, wolf, per({ x: 0, y: 0 }, { x: 8, y: 0 }), rand);
      if (o.strike) strikes++;
      if (o.windingUp) windups++;
    }
    expect(windups).toBeGreaterThan(0);
    expect(strikes).toBe(1);
  });

  it('раненый волк отступает', () => {
    const b = createBrain({ x: 0, y: 0 });
    b.mode = 'chase';
    const o = think(b, wolf, per({ x: 0, y: 0 }, { x: 30, y: 0 }, 0.1), rand);
    expect(b.mode).toBe('flee');
    expect(o.move.x).toBeLessThan(0);
  });

  it('стрелок держит дистанцию', () => {
    const b = createBrain({ x: 0, y: 0 });
    b.mode = 'chase';
    const o = think(b, archer, per({ x: 0, y: 0 }, { x: 20, y: 0 }), rand);
    expect(o.move.x).toBeLessThan(0);
  });

  it('далеко от дома возвращается', () => {
    const b = createBrain({ x: 0, y: 0 });
    b.mode = 'chase';
    think(b, wolf, per({ x: 400, y: 0 }, { x: 420, y: 0 }), rand);
    expect(b.mode).toBe('return');
  });
});
