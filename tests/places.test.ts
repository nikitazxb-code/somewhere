import { describe, expect, it } from 'vitest';
import { TileId } from '../src/art/tiles';
import { GAME_DATA } from '../src/data/gameData';
import { CHUNK, NO_OBJECT, type ChunkData } from '../src/world/chunk';
import { HeroState } from '../src/systems/HeroState';
import { Harvest, HARVEST, MAX_SPOTS, REGROW_SECONDS } from '../src/systems/Harvest';
import { MINOR_KINDS } from '../src/world/SitePlan';
import { SITE_KINDS } from '../src/world/siteLayout';
import { WorldGen } from '../src/world/WorldGen';
import { dungeonMobIds, DUNGEON_THEMES, generateDungeon } from '../src/world/dungeon';

const SEEDS = [1, 42, 777];

describe('новые места', () => {
  it('на каждом seed есть все виды малых мест', () => {
    for (const seed of SEEDS) {
      const kinds = new Set(new WorldGen(seed).sites.sites.map((s) => s.kind));
      for (const k of MINOR_KINDS) expect(kinds.has(k), `${seed}: ${k}`).toBe(true);
    }
  });

  it('у всех сундуков есть таблица лута, у жителей — описание', () => {
    const plan = new WorldGen(42).sites;
    const seenKinds = new Set<string>();
    for (const site of plan.sites) {
      const l = plan.layout(site);
      seenKinds.add(site.kind);
      for (const c of l.chests) {
        if (c.table.startsWith('quest:')) continue;
        expect(GAME_DATA.loot.has(c.table), `${site.kind}: ${c.table}`).toBe(true);
      }
      for (const n of l.npcs) if (n.id) expect(GAME_DATA.npcs.has(n.id), n.id).toBe(true);
      for (const g of l.guards) if (g.mob) expect(GAME_DATA.mobs.has(g.mob), g.mob).toBe(true);
    }
    for (const k of SITE_KINDS) expect(seenKinds.has(k), k).toBe(true);
  });

  it('id сундуков уникальны', () => {
    const plan = new WorldGen(777).sites;
    const ids = new Set<string>();
    for (const site of plan.sites)
      for (const c of plan.layout(site).chests) {
        expect(ids.has(c.id), c.id).toBe(false);
        ids.add(c.id);
      }
  });

  it('малые места не налезают на другие площадки', () => {
    const plan = new WorldGen(1).sites;
    const minor = plan.sites.filter((s) => MINOR_KINDS.has(s.kind));
    for (const m of minor)
      for (const s of plan.sites)
        if (s !== m) expect(Math.hypot(s.x - m.x, s.y - m.y)).toBeGreaterThanOrEqual(s.r + m.r + 8);
  });

  it('у собираемого есть таблицы лута', () => {
    for (const def of Object.values(HARVEST)) expect(GAME_DATA.loot.has(def.table), def.table).toBe(true);
  });
});

/** Мир-заглушка 64×64 с объектами в одном «чанке». */
function fakeWorld() {
  const objects = new Map<number, number>();
  const key = (x: number, y: number) => y * 10000 + x;
  return {
    objects,
    objectAt: (x: number, y: number) => objects.get(key(x, y)) ?? -1,
    setObject: (x: number, y: number, id: number) => {
      if (id < 0) objects.delete(key(x, y));
      else objects.set(key(x, y), id);
    },
    put: (x: number, y: number, id: number) => objects.set(key(x, y), id),
  };
}

describe('собирательство', () => {
  it('сбор оставляет пустой куст и отрастает через время', () => {
    const w = fakeWorld();
    w.put(5, 5, TileId.berryBush);
    let now = 0;
    const got: string[] = [];
    const h = new Harvest(
      w,
      () => now,
      (table) => got.push(table),
    );
    expect(h.interactables(5 * 16 + 8, 5 * 16 + 8)).toHaveLength(1);
    expect(h.harvest(5, 5)).toBe(true);
    expect(got).toEqual(['harvest_berry']);
    expect(w.objectAt(5, 5)).toBe(TileId.bush);
    expect(h.harvest(5, 5)).toBe(false);
    now = REGROW_SECONDS + 1;
    h.update(10);
    expect(w.objectAt(5, 5)).toBe(TileId.berryBush);
    expect(h.size).toBe(0);
  });

  it('собранное помнится в сохранении и накладывается на новый чанк', () => {
    const w = fakeWorld();
    w.put(3, 4, TileId.oreVein);
    const h = new Harvest(
      w,
      () => 0,
      () => {},
    );
    h.harvest(3, 4);
    const saved = h.toSave();
    const h2 = new Harvest(
      fakeWorld(),
      () => 10,
      () => {},
    );
    h2.load(saved);
    const chunk: ChunkData = {
      cx: 0,
      cy: 0,
      ground: new Uint8Array(CHUNK * CHUNK),
      objects: new Uint8Array(CHUNK * CHUNK),
      biome: new Uint8Array(CHUNK * CHUNK),
    };
    chunk.objects[4 * CHUNK + 3] = TileId.oreVein + 1;
    chunk.objects[0] = TileId.herbPlant + 1;
    h2.patch(chunk);
    expect(chunk.objects[4 * CHUNK + 3]).toBe(TileId.rock + 1);
    expect(chunk.objects[0]).toBe(TileId.herbPlant + 1);
    // После отрастания патч уже не действует
    const h3 = new Harvest(
      fakeWorld(),
      () => REGROW_SECONDS * 2,
      () => {},
    );
    h3.load(saved);
    chunk.objects[4 * CHUNK + 3] = TileId.oreVein + 1;
    h3.patch(chunk);
    expect(chunk.objects[4 * CHUNK + 3]).toBe(TileId.oreVein + 1);
    expect(NO_OBJECT).toBe(0);
  });

  it('записей не больше предела, сохранение маленькое', () => {
    const w = fakeWorld();
    const h = new Harvest(
      w,
      () => 0,
      () => {},
    );
    for (let i = 0; i < MAX_SPOTS + 50; i++) {
      w.put(i, 7, TileId.herbPlant);
      h.harvest(i, 7);
    }
    expect(h.size).toBe(MAX_SPOTS);
    expect(JSON.stringify(h.toSave()).length).toBeLessThan(20000);
  });
});

describe('эликсиры', () => {
  it('усиливают на время и не складываются', () => {
    const hero = new HeroState();
    const base = hero.attackPower();
    hero.addItem('elixir_strength', 2);
    expect(hero.useItem('elixir_strength')).toBe('ok');
    const bonus = GAME_DATA.items.get('elixir_strength')?.use?.buff?.amount ?? 0;
    expect(bonus).toBeGreaterThan(0);
    expect(hero.attackPower()).toBe(base + bonus);
    hero.useItem('elixir_strength');
    expect(hero.attackPower()).toBe(base + bonus);
    expect(hero.tickBuffs(30)).toEqual([]);
    expect(hero.tickBuffs(31)).toEqual(['elixir_strength']);
    expect(hero.attackPower()).toBe(base);
  });

  it('работают и при полном здоровье, броня и скорость тоже', () => {
    const hero = new HeroState();
    hero.addItem('elixir_stone');
    hero.addItem('elixir_swift');
    const armor = hero.armorValue();
    expect(hero.useItem('elixir_stone')).toBe('ok');
    expect(hero.useItem('elixir_swift')).toBe('ok');
    expect(hero.armorValue()).toBeGreaterThan(armor);
    expect(hero.speedMul()).toBeGreaterThan(1);
    hero.clearBuffs();
    expect(hero.armorValue()).toBe(armor);
  });

  it('эликсир не выбирается быстрым лечением', () => {
    const hero = new HeroState();
    hero.addItem('elixir_strength');
    hero.takeDamage(50);
    expect(hero.quickHealItem()).toBeNull();
  });
});

describe('подземелья по темам', () => {
  it('все обитатели подземелий есть в данных', () => {
    for (const id of dungeonMobIds()) expect(GAME_DATA.mobs.has(id), id).toBe(true);
  });

  it('в каждой теме есть факелы и убранство', () => {
    for (const theme of DUNGEON_THEMES) {
      const plan = generateDungeon(3, 11, theme);
      const objs = new Set(Array.from(plan.objects).map((o) => o - 1));
      expect(objs.has(TileId.wallTorch), theme).toBe(true);
      const extra = { cave: TileId.rock, crypt: TileId.bones, cult: TileId.rug }[theme];
      expect(objs.has(extra), `${theme}: ${extra}`).toBe(true);
    }
  });
});
