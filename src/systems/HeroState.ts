import { GAME_DATA } from '../data/gameData';
import type { ArmorSlot, BuffStat, ItemDef, PerkDef, PerkStat, WeaponStats } from '../data/types';
import { Emitter } from '../platform/Emitter';
import type { RandomFn } from './combat';
import { levelBonus } from './combat';
import { applyXp, LEVEL_HP, MAX_LEVEL, offerPerks, perkTotal, pickHealItem, xpToNext } from './progression';

export const START_WEAPON = 'sword_old';
export const BASE_HP = 100;
export const BASE_STAMINA = 100;
/** Восстановление выносливости в секунду. */
export const STAMINA_REGEN = 30;
export const DODGE_STAMINA = 30;

export type UseResult = 'ok' | 'full' | 'none';

/** Действующее усиление от эликсира (не сохраняется: живёт минуту). */
export interface ActiveBuff {
  item: string;
  stat: BuffStat;
  amount: number;
  /** Осталось, с. */
  left: number;
}

/** Статы героя, кошелёк, сумка, уровень и перки. Без Phaser: сериализуется на этапе 7. */
export class HeroState {
  maxHp = BASE_HP;
  hp = BASE_HP;
  maxStamina = BASE_STAMINA;
  stamina = BASE_STAMINA;
  level = 1;
  xp = 0;
  gold = 0;
  weaponId = START_WEAPON;
  readonly equipped: Partial<Record<ArmorSlot, string>> = {};
  readonly inventory = new Map<string, number>();
  /** Ранги взятых перков. */
  readonly perks = new Map<string, number>();
  /** Сколько перков ещё можно выбрать. */
  pendingPerks = 0;
  /** Текущее предложение перков: не меняется, пока игрок не выберет. */
  perkOffer: string[] = [];
  /** Действующие усиления (по одному на стат). */
  readonly buffs: ActiveBuff[] = [];
  /** Любое изменение, которое видно в интерфейсе. */
  readonly changed = new Emitter<void>();
  /** Новый уровень (номер уровня). */
  readonly leveledUp = new Emitter<number>();

  constructor(
    private items: ReadonlyMap<string, ItemDef> = GAME_DATA.items,
    private perkDefs: ReadonlyMap<string, PerkDef> = GAME_DATA.perks,
  ) {}

  get weapon(): WeaponStats {
    const w = this.items.get(this.weaponId)?.weapon;
    if (!w) throw new Error(`Оружие ${this.weaponId} не найдено`);
    return w;
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  /** Сумма эффекта взятых перков. */
  perk(stat: PerkStat): number {
    return perkTotal(stat, this.perks, this.perkDefs);
  }

  /** Сумма действующих усилений стата. */
  buff(stat: BuffStat): number {
    let sum = 0;
    for (const b of this.buffs) if (b.stat === stat) sum += b.amount;
    return sum;
  }

  /** Отсчёт усилений; возвращает id эликсиров, чьё действие закончилось. */
  tickBuffs(dt: number): string[] {
    const ended: string[] = [];
    for (let i = this.buffs.length - 1; i >= 0; i--) {
      const b = this.buffs[i] as ActiveBuff;
      b.left -= dt;
      if (b.left <= 0) {
        ended.push(b.item);
        this.buffs.splice(i, 1);
      }
    }
    if (ended.length) this.changed.emit();
    return ended;
  }

  /** Сумма защиты надетой брони, перков и усилений. */
  armorValue(): number {
    let sum = this.perk('armor') + this.buff('armor');
    for (const id of Object.values(this.equipped)) sum += (id && this.items.get(id)?.armor?.defense) || 0;
    return sum;
  }

  /** Прибавка к урону оружия: уровень и перки. */
  damageBonus(): number {
    return levelBonus(this.level) + this.perk('damage') + this.buff('damage');
  }

  /** Урон текущего оружия с бонусами (без разброса). */
  attackPower(): number {
    return this.weapon.damage + this.damageBonus();
  }

  /** Перезарядка удара с учётом перков, с. */
  attackCooldown(): number {
    return this.weapon.cooldown * Math.max(0.5, 1 - this.perk('attackSpeedPct') / 100);
  }

  speedMul(): number {
    return 1 + (this.perk('speedPct') + this.buff('speedPct')) / 100;
  }

  /** Множитель для процентных перков (золото, опыт, лечение). */
  pctMul(stat: 'goldPct' | 'xpPct' | 'healPct'): number {
    return 1 + this.perk(stat) / 100;
  }

  /** Сколько опыта нужно до следующего уровня (0 на последнем). */
  get xpNeeded(): number {
    return this.level >= MAX_LEVEL ? 0 : xpToNext(this.level);
  }

  count(id: string): number {
    return this.inventory.get(id) ?? 0;
  }

  addItem(id: string, n = 1): void {
    if (n <= 0) return;
    this.inventory.set(id, this.count(id) + n);
    this.changed.emit();
  }

  /** Забрать n штук; false, если не хватает. */
  removeItem(id: string, n = 1): boolean {
    const have = this.count(id);
    if (have < n) return false;
    if (have === n) this.inventory.delete(id);
    else this.inventory.set(id, have - n);
    this.changed.emit();
    return true;
  }

  addGold(n: number): void {
    this.gold = Math.max(0, this.gold + n);
    this.changed.emit();
  }

  /** Опыт; при новом уровне: больше здоровья, полное восстановление и перк на выбор. */
  addXp(n: number): number {
    const r = applyXp(this.level, this.xp, n);
    this.xp = r.xp;
    if (r.gained > 0) {
      this.level = r.level;
      this.pendingPerks += r.gained;
      this.recalc();
      this.hp = this.maxHp;
      this.stamina = this.maxStamina;
      this.leveledUp.emit(this.level);
    }
    this.changed.emit();
    return r.gained;
  }

  /** Пересчитать предельные значения после уровня или перка. */
  recalc(): void {
    const hpBefore = this.maxHp;
    this.maxHp = BASE_HP + (this.level - 1) * LEVEL_HP + this.perk('maxHp');
    this.maxStamina = BASE_STAMINA + this.perk('maxStamina');
    // Прибавка к максимуму сразу добавляется и к текущему здоровью
    if (this.maxHp > hpBefore) this.hp += this.maxHp - hpBefore;
    this.hp = Math.min(this.hp, this.maxHp);
    this.stamina = Math.min(this.stamina, this.maxStamina);
  }

  /** Предложение перков на выбор; создаётся один раз, пока есть невыбранный перк. */
  ensureOffer(rand: RandomFn): string[] {
    if (this.pendingPerks <= 0) return [];
    if (this.perkOffer.length === 0) {
      this.perkOffer = offerPerks(this.perkDefs, this.perks, rand);
      // Все перки взяты полностью: выбирать нечего
      if (this.perkOffer.length === 0) this.pendingPerks = 0;
    }
    return this.perkOffer;
  }

  choosePerk(id: string): boolean {
    if (this.pendingPerks <= 0 || !this.perkOffer.includes(id)) return false;
    this.perks.set(id, (this.perks.get(id) ?? 0) + 1);
    this.pendingPerks--;
    this.perkOffer = [];
    this.recalc();
    this.changed.emit();
    return true;
  }

  /** Возвращает true, если герой погиб от этого урона. */
  takeDamage(n: number): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - n);
    this.changed.emit();
    return this.hp === 0;
  }

  heal(n: number): void {
    if (!this.alive) return;
    this.hp = Math.min(this.maxHp, this.hp + n);
    this.changed.emit();
  }

  /** Съесть или выпить расходник. */
  useItem(id: string): UseResult {
    const use = this.items.get(id)?.use;
    if (!use || this.count(id) < 1) return 'none';
    const b = use.buff;
    if (b) {
      // Повторный эликсир того же стата обновляет время, а не складывается
      const same = this.buffs.findIndex((x) => x.stat === b.stat);
      if (same >= 0) this.buffs.splice(same, 1);
      this.buffs.push({ item: id, stat: b.stat, amount: b.amount, left: b.duration });
      this.removeItem(id);
      if (use.heal > 0) this.heal(Math.round(use.heal * this.pctMul('healPct')));
      return 'ok';
    }
    const heal = use.heal;
    if (heal <= 0) return 'none';
    if (this.hp >= this.maxHp) return 'full';
    this.removeItem(id);
    this.heal(Math.round(heal * this.pctMul('healPct')));
    return 'ok';
  }

  /** Расходник для быстрой кнопки (null — нечего). */
  quickHealItem(): string | null {
    return pickHealItem(this.maxHp - this.hp, this.inventory, this.items, this.pctMul('healPct'));
  }

  spendStamina(n: number): boolean {
    if (this.stamina < n) return false;
    this.stamina -= n;
    this.changed.emit();
    return true;
  }

  regen(dt: number): void {
    if (this.stamina >= this.maxStamina) return;
    const rate = STAMINA_REGEN * (1 + this.perk('staminaRegenPct') / 100);
    this.stamina = Math.min(this.maxStamina, this.stamina + rate * dt);
    this.changed.emit();
  }

  /** Экипировать оружие или броню из сумки. Старое возвращается в сумку. */
  equip(id: string): boolean {
    const def = this.items.get(id);
    if (!def || this.count(id) < 1) return false;
    if (def.weapon) {
      this.removeItem(id);
      this.addItem(this.weaponId);
      this.weaponId = id;
    } else if (def.armor) {
      this.removeItem(id);
      const old = this.equipped[def.armor.slot];
      if (old) this.addItem(old);
      this.equipped[def.armor.slot] = id;
    } else return false;
    this.changed.emit();
    return true;
  }

  /** Снять броню в сумку. Оружие не снимается: без него нечем драться. */
  unequip(slot: ArmorSlot): boolean {
    const id = this.equipped[slot];
    if (!id) return false;
    delete this.equipped[slot];
    this.addItem(id);
    return true;
  }

  /** Снять все усиления (смерть). */
  /** Усиление не от предмета (например, за рекламу); повтор того же стата обновляет время. */
  addBuff(source: string, stat: BuffStat, amount: number, duration: number): void {
    const same = this.buffs.findIndex((x) => x.stat === stat);
    if (same >= 0) this.buffs.splice(same, 1);
    this.buffs.push({ item: source, stat, amount, left: duration });
    this.changed.emit();
  }

  clearBuffs(): void {
    this.buffs.length = 0;
    this.changed.emit();
  }

  /** Полное восстановление (костёр, возрождение). */
  restore(): void {
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.changed.emit();
  }
}
