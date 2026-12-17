import { GAME_DATA } from '../data/gameData';
import type { ArmorSlot, ItemDef, WeaponStats } from '../data/types';
import { Emitter } from '../platform/Emitter';

export const START_WEAPON = 'sword_old';
export const BASE_HP = 100;
export const BASE_STAMINA = 100;
/** Восстановление выносливости в секунду. */
export const STAMINA_REGEN = 30;
export const DODGE_STAMINA = 30;

/** Статы героя, кошелёк и сумка. Без Phaser: сериализуется на этапе 7. */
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
  /** Любое изменение, которое видно в интерфейсе. */
  readonly changed = new Emitter<void>();

  constructor(private items: Map<string, ItemDef> = GAME_DATA.items) {}

  get weapon(): WeaponStats {
    const w = this.items.get(this.weaponId)?.weapon;
    if (!w) throw new Error(`Оружие ${this.weaponId} не найдено`);
    return w;
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  /** Сумма защиты надетой брони. */
  armorValue(): number {
    let sum = 0;
    for (const id of Object.values(this.equipped)) sum += (id && this.items.get(id)?.armor?.defense) || 0;
    return sum;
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

  addXp(n: number): void {
    this.xp += n;
    this.changed.emit();
  }

  /** Возвращает true, если герой погиб от этого урона. */
  takeDamage(n: number): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - n);
    this.changed.emit();
    return this.hp === 0;
  }

  heal(n: number): void {
    this.hp = Math.min(this.maxHp, this.hp + n);
    this.changed.emit();
  }

  spendStamina(n: number): boolean {
    if (this.stamina < n) return false;
    this.stamina -= n;
    this.changed.emit();
    return true;
  }

  regen(dt: number): void {
    if (this.stamina >= this.maxStamina) return;
    this.stamina = Math.min(this.maxStamina, this.stamina + STAMINA_REGEN * dt);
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

  /** Полное восстановление (костёр, возрождение). */
  restore(): void {
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.changed.emit();
  }
}
