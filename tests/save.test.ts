import { describe, expect, it } from 'vitest';
import { HeroState } from '../src/systems/HeroState';
import { QuestState } from '../src/systems/QuestState';
import { WorldChanges } from '../src/systems/WorldChanges';
import { GAME_DATA } from '../src/data/gameData';
import { decodeExplored, encodeExplored, rleDecode, rleEncode } from '../src/systems/save/exploredCodec';
import {
  defaultSettings,
  parseSaveFile,
  SAVE_VERSION,
  serializeSaveFile,
  type GameSave,
} from '../src/systems/save/saveFormat';
import {
  applyChanges,
  applyExplored,
  applyHero,
  applyQuests,
  exploredToSave,
  heroToSave,
  sideToSave,
} from '../src/systems/save/snapshot';
import { SaveManager } from '../src/systems/SaveManager';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import { Explored } from '../src/world/Explored';
import { Rng } from '../src/world/rng';
import { darkness, hourAt, phaseAt, weatherAt, DAY_SECONDS } from '../src/systems/dayNight';

function sampleGame(): { save: GameSave; hero: HeroState; quests: QuestState; changes: WorldChanges } {
  const hero = new HeroState();
  hero.addItem('potion_small', 3);
  hero.addItem('hide', 2);
  hero.addGold(123);
  hero.addXp(500);
  hero.weaponId = 'sword_iron';
  hero.equipped.chest = 'jerkin_leather';
  const perk = [...GAME_DATA.perks.keys()][0] ?? '';
  hero.perks.set(perk, 1);
  hero.recalc();
  hero.hp = 37;
  const quests = new QuestState();
  quests.advance('shards');
  quests.addShard('forest');
  const def = GAME_DATA.quests.get('q_hunt');
  if (!def) throw new Error('нет q_hunt');
  quests.accept({ key: 'v3', def, village: 3, target: null });
  quests.onKill('wolf', null);
  const changes = new WorldChanges();
  changes.openedChests.add('c12-1');
  changes.defeatedBosses.add('ent');
  changes.visitedVillages.add(3);
  const explored = new Explored();
  explored.reveal(2048, 2048, 11);
  const save: GameSave = {
    seed: 42,
    seedText: 'eldoria',
    name: 'Тест',
    time: 1234.5,
    pos: { x: 100, y: 200 },
    respawn: { x: 50, y: 60 },
    hero: heroToSave(hero),
    main: quests.main,
    shards: [...quests.shards],
    tracked: quests.tracked,
    side: sideToSave(quests),
    chests: [...changes.openedChests],
    bosses: [...changes.defeatedBosses],
    villages: [...changes.visitedVillages],
    explored: exploredToSave(explored),
    harvest: [2049, 2050, 66, 900],
    pins: [{ x: 2050, y: 2040, kind: 'star' }],
  };
  return { save, hero, quests, changes };
}

describe('сжатие карты исследованного', () => {
  it('PackBits туда и обратно', () => {
    const rng = new Rng(5);
    for (let n = 0; n < 50; n++) {
      const a = new Uint8Array(128);
      for (let i = 0; i < 128; i++) {
        const r = rng.next();
        a[i] = r < 0.4 ? 0 : r < 0.8 ? 255 : Math.floor(rng.next() * 256);
      }
      expect(Array.from(rleDecode(rleEncode(a), 128))).toEqual(Array.from(a));
    }
    expect(rleEncode(new Uint8Array(128).fill(255)).length).toBe(2);
  });

  it('маски чанков восстанавливаются', () => {
    const e = new Explored();
    e.reveal(100, 100, 11);
    e.reveal(900, 40, 7);
    const back = new Explored();
    applyExplored(back, exploredToSave(e));
    expect(back.chunkCount).toBe(e.chunkCount);
    for (let y = 80; y < 120; y++)
      for (let x = 80; x < 120; x++) expect(back.isExplored(x, y)).toBe(e.isExplored(x, y));
    expect(decodeExplored('!!!не base64')).toEqual([]);
  });

  it('долгая прогулка укладывается в 500 КБ', () => {
    // Случайное блуждание на 60 000 шагов с открытием радиуса 11, как в игре
    const e = new Explored();
    const rng = new Rng(77);
    let x = 2048;
    let y = 2048;
    let dir = 0;
    for (let i = 0; i < 60000; i++) {
      if (rng.next() < 0.02) dir = Math.floor(rng.next() * 4);
      x = Math.min(4000, Math.max(90, x + [1, 0, -1, 0][dir]!));
      y = Math.min(4000, Math.max(90, y + [0, 1, 0, -1][dir]!));
      if (i % 4 === 0) e.reveal(x, y, 11);
    }
    const text = encodeExplored(e.entries());
    expect(e.chunkCount).toBeGreaterThan(500);
    expect(text.length).toBeLessThan(500_000);
  });

  it('весь мир открыт — всё равно меньше 500 КБ', () => {
    const entries: [number, Uint8Array][] = [];
    for (let k = 0; k < 128 * 128; k++) entries.push([k, new Uint8Array(128).fill(255)]);
    expect(encodeExplored(entries).length).toBeLessThan(500_000);
  });
});

describe('файл сохранения', () => {
  it('пустое и битое сохранение дают чистый файл', () => {
    for (const text of [null, '', '{', '[]', '"x"', '{"version":1,"game":{"seed":"x"}}']) {
      const f = parseSaveFile(text);
      expect(f.version).toBe(SAVE_VERSION);
      expect(f.game).toBeNull();
      expect(f.settings).toEqual(defaultSettings());
    }
  });

  it('сохранение из будущей версии не ломает игру', () => {
    expect(parseSaveFile(JSON.stringify({ version: 999, game: {} })).game).toBeNull();
  });

  it('миграция версии 0: игра в корне файла', () => {
    const { save } = sampleGame();
    const f = parseSaveFile(JSON.stringify(save));
    expect(f.game?.seed).toBe(42);
    expect(f.game?.hero.gold).toBe(save.hero.gold);
    expect(f.settings).toEqual(defaultSettings());
  });

  it('настройки ограничены допустимыми значениями', () => {
    const f = parseSaveFile(
      JSON.stringify({ version: 1, settings: { music: 7, sfx: -1, uiScale: 3, lang: 'xx' } }),
    );
    expect(f.settings).toEqual({ ...defaultSettings(), music: 1, sfx: 0, uiScale: 1, lang: null });
  });

  it('сохранение и загрузка возвращают то же состояние', () => {
    const { save, hero, quests, changes } = sampleGame();
    const text = serializeSaveFile({ version: SAVE_VERSION, settings: defaultSettings(), game: save });
    const loaded = parseSaveFile(text).game;
    if (!loaded) throw new Error('игра не загрузилась');
    expect(loaded).toEqual(save);

    const h2 = new HeroState();
    applyHero(h2, loaded.hero);
    expect(heroToSave(h2)).toEqual(heroToSave(hero));
    const q2 = new QuestState();
    applyQuests(q2, loaded.main, loaded.shards, loaded.side, loaded.tracked);
    expect(q2.main).toBe(quests.main);
    expect([...q2.shards]).toEqual([...quests.shards]);
    expect(sideToSave(q2)).toEqual(sideToSave(quests));
    expect(q2.tracked).toBe(quests.tracked);
    const c2 = new WorldChanges();
    applyChanges(c2, loaded.chests, loaded.bosses, loaded.villages);
    expect([...c2.openedChests]).toEqual([...changes.openedChests]);
    expect([...c2.defeatedBosses]).toEqual([...changes.defeatedBosses]);
    expect(text.length).toBeLessThan(500_000);
  });

  it('неизвестные предметы и перки отбрасываются', () => {
    const { save } = sampleGame();
    save.hero.inventory.push(['no_such_item', 5]);
    save.hero.weapon = 'no_such_weapon';
    save.hero.perks.push(['no_such_perk', 1]);
    const h = new HeroState();
    applyHero(h, save.hero);
    expect(h.count('no_such_item')).toBe(0);
    expect(h.weaponId).not.toBe('no_such_weapon');
    expect(h.perks.has('no_such_perk')).toBe(false);
  });
});

describe('менеджер сохранений', () => {
  it('пишет только после загрузки и через платформу', async () => {
    const p = new LocalPlatform();
    await p.init();
    const m = new SaveManager(p);
    await m.flush();
    expect(await p.load()).toBeNull();
    await m.load();
    const { save } = sampleGame();
    m.gameSource = () => save;
    await m.flush();
    expect(parseSaveFile(await p.load()).game?.seed).toBe(42);
    expect(m.lastSize).toBeGreaterThan(0);
  });
});

describe('сутки и погода', () => {
  it('игра начинается утром, сутки — 9 минут', () => {
    expect(hourAt(0)).toBe(8);
    expect(phaseAt(hourAt(0))).toBe('day');
    expect(hourAt(DAY_SECONDS)).toBeCloseTo(8);
    expect(phaseAt(19)).toBe('evening');
    expect(phaseAt(23)).toBe('night');
    expect(phaseAt(3)).toBe('night');
  });

  it('темнота плавная, ночью максимальна', () => {
    expect(darkness(12)).toBe(0);
    expect(darkness(0)).toBe(1);
    expect(darkness(19.5)).toBeGreaterThan(0);
    expect(darkness(19.5)).toBeLessThan(1);
    expect(darkness(6)).toBeGreaterThan(0);
  });

  it('погода детерминирована и бывает разной', () => {
    const seen = new Set<string>();
    for (let t = 0; t < DAY_SECONDS * 20; t += DAY_SECONDS / 4) {
      expect(weatherAt(42, t)).toBe(weatherAt(42, t));
      seen.add(weatherAt(42, t));
    }
    expect(weatherAt(42, 0)).toBe('clear');
    expect(seen.size).toBe(3);
  });
});
