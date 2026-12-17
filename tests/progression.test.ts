import { describe, expect, it } from 'vitest';
import perksJson from '../data/perks.json';
import { GAME_DATA } from '../src/data/gameData';
import { parsePerks } from '../src/data/validate';
import { levelBonus } from '../src/systems/combat';
import { BASE_HP, HeroState } from '../src/systems/HeroState';
import { dictFor, LANGS } from '../src/systems/I18n';
import {
  applyXp,
  LEVEL_HP,
  MAX_LEVEL,
  offerPerks,
  PERK_CHOICES,
  pickHealItem,
  xpToNext,
} from '../src/systems/progression';
import { Rng } from '../src/world/rng';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const rand = (seed = 1) => {
  const r = new Rng(seed);
  return () => r.next();
};

describe('уровни', () => {
  it('порог опыта растёт с уровнем', () => {
    for (let l = 1; l < MAX_LEVEL; l++) expect(xpToNext(l + 1)).toBeGreaterThan(xpToNext(l));
    expect(xpToNext(1)).toBe(40);
  });

  it('опыт переносится, несколько уровней за раз', () => {
    expect(applyXp(1, 0, 39)).toEqual({ level: 1, xp: 39, gained: 0 });
    expect(applyXp(1, 30, 15)).toEqual({ level: 2, xp: 5, gained: 1 });
    const big = applyXp(1, 0, xpToNext(1) + xpToNext(2) + 3);
    expect(big).toEqual({ level: 3, xp: 3, gained: 2 });
  });

  it('на последнем уровне опыт не копится', () => {
    expect(applyXp(MAX_LEVEL, 0, 99999)).toEqual({ level: MAX_LEVEL, xp: 0, gained: 0 });
    expect(applyXp(MAX_LEVEL - 1, 0, 1e9).level).toBe(MAX_LEVEL);
  });

  it('новый уровень: +здоровье, +урон, перк на выбор, полное здоровье', () => {
    const h = new HeroState();
    h.takeDamage(50);
    const power = h.attackPower();
    let lv = 0;
    h.leveledUp.on((n) => (lv = n));
    expect(h.addXp(xpToNext(1))).toBe(1);
    expect(lv).toBe(2);
    expect(h.maxHp).toBe(BASE_HP + LEVEL_HP);
    expect(h.hp).toBe(h.maxHp);
    expect(h.attackPower()).toBe(power + levelBonus(2) - levelBonus(1));
    expect(h.pendingPerks).toBe(1);
  });
});

describe('перки', () => {
  it('у каждого перка есть название и описание на обоих языках', () => {
    for (const lang of LANGS) {
      const d = dictFor(lang);
      for (const id of GAME_DATA.perks.keys()) {
        expect(d[`perk.${id}.name`], `${lang} perk.${id}.name`).toBeTruthy();
        expect(d[`perk.${id}.desc`], `${lang} perk.${id}.desc`).toBeTruthy();
      }
    }
  });

  it('хватает рангов на все уровни', () => {
    let ranks = 0;
    for (const p of GAME_DATA.perks.values()) ranks += p.maxRank;
    expect(ranks).toBeGreaterThanOrEqual(MAX_LEVEL - 1);
  });

  it('валидатор ловит неизвестный стат', () => {
    const bad = clone(perksJson) as unknown as { perks: { effects: Record<string, number> }[] };
    (bad.perks[0] as { effects: Record<string, number> }).effects = { flying: 1 };
    expect(() => parsePerks(bad)).toThrow(/flying/);
  });

  it('предложение: три разных перка, без взятых полностью', () => {
    const ranks = new Map<string, number>();
    for (const p of GAME_DATA.perks.values())
      if (p.id !== 'might' && p.id !== 'vigor') ranks.set(p.id, p.maxRank);
    const offer = offerPerks(GAME_DATA.perks, ranks, rand(3));
    expect(offer.sort()).toEqual(['might', 'vigor']);
    const full = offerPerks(GAME_DATA.perks, new Map(), rand(5));
    expect(full).toHaveLength(PERK_CHOICES);
    expect(new Set(full).size).toBe(PERK_CHOICES);
  });

  it('выбор перка меняет статы; предложение не меняется до выбора', () => {
    const h = new HeroState();
    h.addXp(xpToNext(1));
    const offer = h.ensureOffer(rand(9));
    expect(h.ensureOffer(rand(10))).toEqual(offer);
    expect(h.choosePerk('nonexistent')).toBe(false);
    h.perkOffer = ['vigor', 'might', 'toughSkin'];
    const hp = h.maxHp;
    const armor = h.armorValue();
    expect(h.choosePerk('vigor')).toBe(true);
    expect(h.maxHp).toBe(hp + 20);
    expect(h.hp).toBe(h.maxHp);
    expect(h.pendingPerks).toBe(0);
    expect(h.choosePerk('might')).toBe(false);
    h.perks.set('toughSkin', 2);
    expect(h.armorValue()).toBe(armor + 4);
  });

  it('ярость ускоряет удар, скорость ходьбы растёт', () => {
    const h = new HeroState();
    const cd = h.attackCooldown();
    h.perks.set('fury', 2);
    h.perks.set('swift', 1);
    expect(h.attackCooldown()).toBeCloseTo(cd * 0.8);
    expect(h.speedMul()).toBeCloseTo(1.08);
  });
});

describe('инвентарь и экипировка', () => {
  it('экипировка меняет атаку и защиту', () => {
    const h = new HeroState();
    const atk = h.attackPower();
    h.addItem('sword_steel');
    expect(h.equip('sword_steel')).toBe(true);
    expect(h.attackPower()).toBeGreaterThan(atk);
    expect(h.count('sword_old')).toBe(1);

    h.addItem('helm_iron');
    expect(h.armorValue()).toBe(0);
    h.equip('helm_iron');
    expect(h.armorValue()).toBe(GAME_DATA.items.get('helm_iron')?.armor?.defense);
    expect(h.unequip('head')).toBe(true);
    expect(h.armorValue()).toBe(0);
    expect(h.count('helm_iron')).toBe(1);
    expect(h.unequip('head')).toBe(false);
  });

  it('расходник лечит и тратится; при полном здоровье не тратится', () => {
    const h = new HeroState();
    h.addItem('potion_small', 2);
    expect(h.useItem('potion_small')).toBe('full');
    expect(h.count('potion_small')).toBe(2);
    h.takeDamage(60);
    expect(h.useItem('potion_small')).toBe('ok');
    expect(h.hp).toBe(40 + 35);
    expect(h.count('potion_small')).toBe(1);
    expect(h.useItem('wood')).toBe('none');
  });

  it('травник усиливает лечение', () => {
    const h = new HeroState();
    h.perks.set('herbalist', 1);
    h.addItem('potion_small');
    h.takeDamage(90);
    h.useItem('potion_small');
    expect(h.hp).toBe(10 + 49);
  });

  it('быстрый слот берёт самое слабое лечение, которого хватает', () => {
    const owned = new Map([
      ['potion_small', 1],
      ['potion_big', 1],
      ['bread', 3],
      ['wood', 5],
    ]);
    expect(pickHealItem(10, owned, GAME_DATA.items)).toBe('bread');
    expect(pickHealItem(30, owned, GAME_DATA.items)).toBe('potion_small');
    expect(pickHealItem(70, owned, GAME_DATA.items)).toBe('potion_big');
    expect(pickHealItem(500, owned, GAME_DATA.items)).toBe('potion_big');
    expect(pickHealItem(10, new Map([['wood', 1]]), GAME_DATA.items)).toBeNull();
  });
});
