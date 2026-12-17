import type { Sfx } from '../audio/sfx';
import { GAME_DATA } from '../data/gameData';
import type { ItemDef, ProjectileKind } from '../data/types';
import type { Mob } from '../entities/Mob';
import type { Player } from '../entities/Player';
import { normalize, type Vec2 } from '../input/moveVector';
import type { TileWorld } from '../world/TileWorld';
import type { Rng } from '../world/rng';
import { inArc, rollDamage } from './combat';
import type { Drops } from './Drops';
import type { Effects } from './Effects';
import type { HeroState } from './HeroState';
import { rollLoot } from './loot';
import type { MobManager } from './MobManager';
import type { Projectile, Projectiles } from './Projectiles';

/** Сообщение для интерфейса: ключ i18n и параметры. */
export type Notify = (key: string, params?: Record<string, string | number>) => void;

/** Насколько оружие лучше текущего (для автоматической экипировки). */
export function isUpgrade(hero: HeroState, def: ItemDef): boolean {
  if (def.weapon) {
    // Стрелковое без боеприпасов не берём автоматически
    if (def.weapon.ammo && hero.count(def.weapon.ammo) === 0) return false;
    const cur = hero.weapon;
    return def.weapon.damage / def.weapon.cooldown > cur.damage / cur.cooldown;
  }
  if (def.armor) {
    const curId = hero.equipped[def.armor.slot];
    const cur = curId ? (GAME_DATA.items.get(curId)?.armor?.defense ?? 0) : 0;
    return def.armor.defense > cur;
  }
  return false;
}

/**
 * Бой: удары героя, удары и выстрелы мобов, снаряды, смерть мобов и добыча.
 * Сцена только передаёт ввод и вызывает update.
 */
export class CombatSystem {
  private rand: () => number;
  /** Колбэк смерти героя. */
  onPlayerDeath: () => void = () => {};
  /** Моб повержен (до того, как вернулся в пул). */
  onMobKilled: (m: Mob) => void = () => {};

  constructor(
    private hero: HeroState,
    private player: Player,
    private mobs: MobManager,
    private projectiles: Projectiles,
    private drops: Drops,
    private effects: Effects,
    private store: TileWorld,
    rng: Rng,
    private notify: Notify,
  ) {
    this.rand = () => rng.next();
  }

  /** Сменить тайловый мир: снаряды и добыча на земле исчезают. */
  setWorld(world: TileWorld): void {
    this.store = world;
    this.projectiles.clear();
    this.drops.clear();
  }

  /** Центр тела героя. */
  private get center(): Vec2 {
    return { x: this.player.x, y: this.player.cy };
  }

  /** Досягаемость текущего оружия до центра цели. */
  reachFor(mob: Mob): number {
    const w = this.hero.weapon;
    return w.type === 'melee' ? w.range + mob.radius : w.range * 0.85;
  }

  /**
   * Цель для автоприцела: ближайший моб в досягаемости.
   * facing задаёт предпочтительный сектор (клавиатура); null — любой (touch).
   * Если в секторе никого, берётся ближайший в зоне удара: враг сбоку не останется без ответа.
   */
  autoAim(facing: Vec2 | null, extra: number): Mob | null {
    const w = this.hero.weapon;
    const c = this.center;
    const base = w.type === 'melee' ? w.range : w.range * 0.85;
    const range = base + extra;
    if (!facing) return this.mobs.nearest(c.x, c.y, range);
    return (
      this.mobs.nearest(c.x, c.y, range, (m) =>
        inArc(m.cx - c.x, m.cy - c.y, facing.x, facing.y, range + m.radius, 140),
      ) ?? this.mobs.nearest(c.x, c.y, w.type === 'melee' ? base : 0)
    );
  }

  /** Атака героя в направлении dir. */
  /** Звук события боя (задаёт сцена; по умолчанию тишина). */
  onSound: (s: Sfx) => void = () => undefined;

  playerAttack(dir: Vec2): boolean {
    const w = this.hero.weapon;
    if (!this.player.attackReady) return false;
    if (w.ammo && this.hero.count(w.ammo) === 0) {
      this.notify('toast.noAmmo');
      return false;
    }
    if (!this.player.attack(dir, this.hero.attackCooldown(), w.type === 'melee')) return false;
    const d = normalize(Math.hypot(dir.x, dir.y) > 0.01 ? dir : { x: 0, y: 1 });
    const c = this.center;
    const power = this.hero.attackPower();
    this.onSound(w.type === 'melee' ? 'swing' : 'shoot');
    if (w.type === 'melee') {
      this.mobs.forEachActive((m) => {
        if (inArc(m.cx - c.x, m.cy - c.y, d.x, d.y, w.range + m.radius, w.arc)) this.damageMob(m, power, c);
      });
    } else if (w.projectile && w.projectileSpeed) {
      if (w.ammo) this.hero.removeItem(w.ammo);
      this.projectiles.fire(
        'player',
        w.projectile,
        { x: c.x + d.x * 6, y: c.y + d.y * 6 },
        d,
        w.projectileSpeed,
        w.range,
        power,
      );
    }
    return true;
  }

  private damageMob(m: Mob, power: number, from: Vec2): void {
    if (m.dead || m.invuln > 0) return;
    const { amount } = rollDamage({ weapon: power, levelBonus: 0, armor: m.def.armor }, this.rand);
    if (m.hurt(amount, from)) {
      this.onSound('kill');
      this.killMob(m);
    } else this.onSound('hit');
  }

  private killMob(m: Mob): void {
    const x = m.x;
    const y = m.y - 2;
    this.effects.puff(x, m.cy, m.def.sprite.size / 16);
    m.disable();
    const heal = this.hero.perk('healOnKill');
    if (heal > 0) this.hero.heal(heal);
    this.hero.addXp(Math.round(m.def.xp * this.hero.pctMul('xpPct')));
    this.onMobKilled(m);
    this.dropLoot(m.def.loot, x, y);
  }

  /** Добыча по таблице лута в точке (смерть моба, сундук). */
  dropLoot(tableId: string, x: number, y: number): void {
    const table = GAME_DATA.loot.get(tableId);
    if (!table) return;
    const loot = rollLoot(table, this.rand);
    loot.gold = Math.round(loot.gold * this.hero.pctMul('goldPct'));
    // Золото кучками до 5 монет, чтобы было видно, сколько выпало
    if (loot.gold > 0) {
      const piles = Math.min(5, loot.gold);
      for (let i = 0; i < piles; i++) {
        const n = Math.floor(loot.gold / piles) + (i < loot.gold % piles ? 1 : 0);
        this.drops.spawn(null, n, x, y, this.rand);
      }
    }
    for (const it of loot.items) this.drops.spawn(it.id, it.count, x, y, this.rand);
  }

  /** Моб закончил замах. */
  mobStrike(m: Mob): void {
    if (this.player.dead) return;
    const c = this.center;
    if (m.def.ai === 'ranged' && m.def.projectile) {
      const dir = { x: c.x - m.cx, y: c.y - m.cy };
      this.projectiles.fire(
        'mob',
        m.def.projectile.kind,
        { x: m.cx, y: m.cy },
        dir,
        m.def.projectile.speed,
        m.def.reach * 1.4,
        m.def.damage,
      );
      return;
    }
    const d = Math.hypot(c.x - m.cx, c.y - m.cy);
    if (d <= m.def.reach + 6) this.damagePlayer(m.def.damage, { x: m.cx, y: m.cy });
  }

  /** Снаряд врага (боссы). */
  fireMob(kind: ProjectileKind, from: Vec2, dir: Vec2, speed: number, range: number, power: number): void {
    this.projectiles.fire('mob', kind, from, dir, speed, range, power);
  }

  damagePlayer(power: number, from: Vec2): void {
    if (this.player.invulnerable) return;
    const { amount } = rollDamage({ weapon: power, levelBonus: 0, armor: this.hero.armorValue() }, this.rand);
    this.player.hurt(from);
    this.onSound('hurt');
    if (this.hero.takeDamage(amount)) {
      this.onSound('death');
      this.player.die();
      this.effects.puff(this.player.x, this.player.cy);
      this.projectiles.clear();
      this.onPlayerDeath();
    }
  }

  update(dt: number): void {
    this.projectiles.update(dt, {
      blocksShot: (tx, ty) => this.store.blocksShot(tx, ty),
      hit: (p, x, y, r) => this.projectileHit(p, x, y, r),
      burst: (p, x, y) => {
        if (p.kind !== 'arrow') this.effects.puff(x, y, 0.5);
      },
    });
    this.drops.update(dt, this.player.dead ? null : { x: this.player.x, y: this.player.y - 3 }, (d) => {
      if (d.item === null) {
        this.hero.addGold(d.count);
        this.onSound('coin');
        this.notify('toast.gold', { n: d.count });
        return;
      }
      this.onSound('pickup');
      this.pickItem(d.item, d.count);
    });
  }

  private projectileHit(p: Projectile, x: number, y: number, r: number): boolean {
    if (p.owner === 'mob') {
      if (this.player.dead || this.player.invulnerable) return false;
      if (Math.hypot(this.player.x - x, this.player.cy - y) > r + 5) return false;
      this.damagePlayer(p.power, { x: x - p.vx * 0.05, y: y - p.vy * 0.05 });
      return true;
    }
    const m = this.mobs.nearest(x, y, r);
    if (!m) return false;
    this.damageMob(m, p.power, { x: x - p.vx * 0.05, y: y - p.vy * 0.05 });
    return true;
  }

  /** Подбор предмета; заметно лучшее снаряжение надевается сразу. */
  private pickItem(id: string, count: number): void {
    const def = GAME_DATA.items.get(id);
    if (!def) return;
    this.hero.addItem(id, count);
    this.notify('toast.pickup', { n: count, name: `item.${id}` });
    if ((def.weapon || def.armor) && isUpgrade(this.hero, def) && this.hero.equip(id))
      this.notify('toast.equipped', { name: `item.${id}` });
  }
}
