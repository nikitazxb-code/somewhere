import { describe, expect, it } from 'vitest';
import dialoguesJson from '../data/dialogues.json';
import en from '../data/i18n/en.json';
import ru from '../data/i18n/ru.json';
import { GAME_DATA } from '../src/data/gameData';
import { parseDialogues } from '../src/data/validate';
import { DialogSession } from '../src/systems/dialog';
import { HeroState } from '../src/systems/HeroState';
import { buy, buyPrice, sell, sellPrice, stockFor } from '../src/systems/trade';

const item = (id: string) => {
  const d = GAME_DATA.items.get(id);
  if (!d) throw new Error(id);
  return d;
};

describe('диалоги', () => {
  it('все тексты диалогов и имена жителей есть в обоих языках', () => {
    const keys = new Set<string>();
    for (const d of GAME_DATA.dialogues.values())
      for (const n of Object.values(d.nodes)) {
        n.text.forEach((k) => keys.add(k));
        n.options.forEach((o) => keys.add(o.text));
      }
    for (const n of GAME_DATA.npcs.values()) keys.add(`npc.${n.id}`);
    for (const k of keys) {
      expect(ru, k).toHaveProperty([k]);
      expect(en, k).toHaveProperty([k]);
    }
    for (const id of ['slime_king', 'cultist_chief']) expect(ru).toHaveProperty([`mob.${id}`]);
  });

  it('валидация ловит переход в несуществующий узел', () => {
    const bad = structuredClone(dialoguesJson) as {
      dialogues: Record<string, { nodes: Record<string, { options: { next?: string }[] }> }>;
    };
    const opt = bad.dialogues.elder?.nodes.hello?.options[0];
    if (opt) opt.next = 'nowhere';
    expect(() => parseDialogues(bad)).toThrow(/nowhere/);
  });

  it('разговор идёт по узлам и заканчивается действием', () => {
    const d = GAME_DATA.dialogues.get('trader');
    if (!d) throw new Error('нет диалога');
    const s = new DialogSession(d, () => 0);
    expect(s.view().options).toHaveLength(3);
    const step = s.choose(1);
    expect(step?.kind).toBe('node');
    expect(s.choose(0)).toEqual({ kind: 'action', action: 'trade' });
    expect(s.choose(9)).toBeNull();
  });
});

describe('торговля', () => {
  it('скупщик платит половину, минимум 1', () => {
    expect(sellPrice(item('sword_iron'))).toBe(Math.floor(item('sword_iron').value / 2));
    expect(sellPrice(item('arrows'))).toBeGreaterThanOrEqual(1);
    expect(buyPrice(item('sword_iron'))).toBe(item('sword_iron').value);
  });

  it('покупка и продажа меняют золото и сумку', () => {
    const h = new HeroState();
    h.gold = 5;
    expect(buy(h, item('sword_iron'))).toBe('noGold');
    h.gold = 500;
    expect(buy(h, item('sword_iron'))).toBe('ok');
    expect(h.count('sword_iron')).toBe(1);
    expect(h.gold).toBe(500 - buyPrice(item('sword_iron')));
    expect(sell(h, item('sword_iron'))).toBe('ok');
    expect(sell(h, item('sword_iron'))).toBe('none');
    expect(h.gold).toBe(500 - buyPrice(item('sword_iron')) + sellPrice(item('sword_iron')));
  });

  it('ассортимент деревни детерминирован, зелья есть всегда', () => {
    const trader = [...GAME_DATA.npcs.values()].find((n) => n.role === 'trader');
    if (!trader) throw new Error('нет торговца');
    const a = stockFor(3, 10, trader.stock);
    expect(stockFor(3, 10, trader.stock)).toEqual(a);
    expect(a).toContain('potion_small');
    expect(a.length).toBeLessThanOrEqual(8);
    expect(new Set(a).size).toBe(a.length);
  });
});
