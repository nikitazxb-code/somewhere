import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TILE } from '../art/tiles';
import { GAME_DATA } from '../data/gameData';
import type { BossAttack, BossDef } from '../data/types';
import type { Mob } from '../entities/Mob';
import { Emitter } from '../platform/Emitter';
import type { Vec2 } from '../input/moveVector';
import { moveBox } from '../world/collision';
import type { Rng } from '../world/rng';
import type { Site } from '../world/siteLayout';
import { attackZones, inZone, phaseIndex, ringDirections, type Zone } from './bossLogic';
import type { CombatSystem } from './CombatSystem';
import type { Effects } from './Effects';
import type { MobManager } from './MobManager';

/** Метка босса на мобе. */
const TAG = 'arena:';
/** Бой сбрасывается, если герой ушёл дальше края арены на столько тайлов. */
const LEASH = 10;
/** Дальше этого (px) босс сближается быстрее. */
const FAR = 80;
const FAR_BOOST = 2.5;
/** Бой начинается, когда герой зашёл на столько тайлов внутрь арены. */
const ENTER_DEPTH = 3;
const DASH_SPEED = 240;
const MAX_MINIONS = 4;
const PROJECTILE_SPEED = 95;
const PROJECTILE_RANGE = 220;

interface Arena {
  site: Site;
  bossId: string;
  spot: Vec2;
}

type State =
  | { kind: 'chase'; cd: number }
  | { kind: 'windup'; attack: BossAttack; zones: Zone[]; t: number; total: number }
  | { kind: 'dash'; dir: Vec2; left: number; damage: number; hit: boolean; r: number };

interface Fight {
  arena: Arena;
  def: BossDef;
  mob: Mob;
  phase: number;
  state: State;
  minions: Mob[];
}

export interface BossHooks {
  /** Можно ли сейчас драться с этим боссом (побеждён, нужны осколки). */
  canFight(bossId: string): boolean;
  notify(key: string, params?: Record<string, string | number>): void;
  /** Замах босса (звук телеграфа). */
  windup(): void;
}

/** Бои с боссами на аренах: фазы, телеграф зон, рывки, веер снарядов, призыв. */
export class BossFight {
  private arenas = new Map<number, Arena>();
  private fight: Fight | null = null;
  private gfx: Phaser.GameObjects.Graphics;
  private time = 0;
  /** Начало и конец боя (для полосы здоровья в интерфейсе). */
  readonly started = new Emitter<Mob>();
  readonly ended = new Emitter<void>();

  constructor(
    scene: Phaser.Scene,
    private mobs: MobManager,
    private combat: CombatSystem,
    private effects: Effects,
    private rng: Rng,
    private hooks: BossHooks,
  ) {
    this.gfx = scene.add.graphics().setDepth(-1);
  }

  get active(): Mob | null {
    return this.fight?.mob ?? null;
  }

  arm(site: Site, bossId: string, spot: Vec2): void {
    this.arenas.set(site.id, { site, bossId, spot });
  }

  disarm(site: Site): void {
    if (this.fight?.arena.site.id === site.id) this.reset();
    this.arenas.delete(site.id);
  }

  /** Убрать всё (смена мира, возрождение). */
  reset(): void {
    const f = this.fight;
    if (f) {
      if (!f.mob.dead) f.mob.disable();
      for (const m of f.minions) if (!m.dead) m.disable();
      this.fight = null;
      this.ended.emit();
    }
    this.gfx.clear();
  }

  /** Моб повержен: id босса, если это был босс. */
  onKilled(m: Mob): string | null {
    if (!m.tag?.startsWith(TAG)) return null;
    const id = m.tag.slice(TAG.length);
    if (this.fight?.mob === m) {
      for (const mm of this.fight.minions) if (!mm.dead) mm.disable();
      this.fight = null;
      this.gfx.clear();
      this.ended.emit();
    }
    return id;
  }

  update(dt: number, hero: Vec2 | null): void {
    this.time += dt;
    const f = this.fight;
    if (!f) {
      if (hero) this.tryStart(hero);
      return;
    }
    const a = f.arena;
    const center = { x: (a.site.x + 0.5) * TILE, y: (a.site.y + 0.5) * TILE };
    if (!hero || Math.hypot(hero.x - center.x, hero.y - center.y) > (a.site.r + LEASH) * TILE) {
      this.reset();
      return;
    }
    f.minions = f.minions.filter((m) => !m.dead);
    const m = f.mob;
    m.tickTimers(dt);
    this.checkPhase(f);
    const body = { x: m.cx, y: m.cy };
    const speed = m.def.speed * (f.def.phases[f.phase]?.speed ?? 1);
    let move: Vec2 = { x: 0, y: 0 };
    const st = f.state;
    if (st.kind === 'chase') {
      m.windingUp = false;
      const dx = hero.x - body.x;
      const dy = hero.y - body.y;
      const d = Math.hypot(dx, dy);
      // Издалека босс спешит к герою, вблизи идёт своим шагом
      const k = d > FAR ? FAR_BOOST : 1;
      if (d > 22) move = { x: (dx / d) * speed * k, y: (dy / d) * speed * k };
      st.cd -= dt;
      if (st.cd <= 0) this.beginAttack(f, hero);
    } else if (st.kind === 'windup') {
      m.windingUp = true;
      st.t -= dt;
      if (st.t <= 0) this.resolve(f, st.attack, st.zones, hero);
    } else {
      m.windingUp = false;
      const step = DASH_SPEED * dt;
      move = { x: st.dir.x * DASH_SPEED, y: st.dir.y * DASH_SPEED };
      st.left -= step;
      if (!st.hit && Math.hypot(hero.x - body.x, hero.y - body.y) <= st.r + 8) {
        st.hit = true;
        this.combat.damagePlayer(st.damage, body);
      }
      if (st.left <= 0) f.state = { kind: 'chase', cd: 0.9 };
    }
    if (move.x || move.y) {
      const next = moveBox(
        { x: m.x, y: m.y, w: m.boxW, h: m.boxH },
        move.x * dt,
        move.y * dt,
        TILE,
        // Великан проходит сквозь колонны и обломки: держит его только граница арены
        () => false,
      );
      // Босс не покидает арену
      const lim = (a.site.r - 1) * TILE;
      const ox = next.x - center.x;
      const oy = next.y - center.y;
      const od = Math.hypot(ox, oy);
      const nx = od > lim ? center.x + (ox / od) * lim : next.x;
      const ny = od > lim ? center.y + (oy / od) * lim : next.y;
      const stuck = Math.hypot(nx - m.x, ny - m.y) < Math.hypot(move.x, move.y) * dt * 0.3;
      m.setPosition(nx, ny);
      if (stuck && f.state.kind === 'dash') f.state = { kind: 'chase', cd: 0.9 };
    }
    m.syncVisuals(f.state.kind === 'chase' ? { x: hero.x - m.x, y: 0 } : null, move.x !== 0 || move.y !== 0);
    this.draw(f);
  }

  private tryStart(hero: Vec2): void {
    for (const a of this.arenas.values()) {
      const cx = (a.site.x + 0.5) * TILE;
      const cy = (a.site.y + 0.5) * TILE;
      if (Math.hypot(hero.x - cx, hero.y - cy) > (a.site.r - ENTER_DEPTH) * TILE) continue;
      if (!this.hooks.canFight(a.bossId)) continue;
      const def = GAME_DATA.bosses.get(a.bossId);
      const mobDef = def ? GAME_DATA.mobs.get(def.mob) : undefined;
      if (!def || !mobDef) continue;
      const mob = this.mobs.spawnAt(mobDef, (a.spot.x + 0.5) * TILE, (a.spot.y + 0.9) * TILE);
      if (!mob) return;
      mob.controlled = true;
      mob.tag = TAG + def.id;
      this.fight = { arena: a, def, mob, phase: 0, state: { kind: 'chase', cd: 1.5 }, minions: [] };
      this.effects.puff(mob.x, mob.cy, 2);
      this.hooks.notify('boss.appears', { name: `mob.${mobDef.id}` });
      this.started.emit(mob);
      return;
    }
  }

  private checkPhase(f: Fight): void {
    const idx = phaseIndex(f.def, f.mob.hp / f.mob.def.hp);
    if (idx <= f.phase) return;
    f.phase = idx;
    // Смена фазы: короткая передышка, босс неуязвим и злится
    f.mob.invuln = 1;
    f.state = { kind: 'chase', cd: 1.2 };
    this.effects.puff(f.mob.x, f.mob.cy, 2.2);
    this.hooks.notify('boss.phase');
  }

  private beginAttack(f: Fight, hero: Vec2): void {
    const attacks = f.def.phases[f.phase]?.attacks ?? [];
    const attack = attacks[this.rng.int(0, attacks.length - 1)];
    if (!attack) return;
    const body = { x: f.mob.cx, y: f.mob.cy };
    const zones = attackZones(attack, body, hero, () => this.rng.next());
    f.state = { kind: 'windup', attack, zones, t: attack.windup, total: attack.windup };
    this.hooks.windup();
  }

  private resolve(f: Fight, a: BossAttack, zones: Zone[], hero: Vec2): void {
    const m = f.mob;
    const body = { x: m.cx, y: m.cy };
    f.state = { kind: 'chase', cd: a.cooldown };
    switch (a.kind) {
      case 'slam':
      case 'target':
        for (const z of zones) {
          if (z.kind === 'circle') this.effects.puff(z.x, z.y, z.r / 14);
          if (inZone(z, hero)) {
            this.combat.damagePlayer(a.damage, z.kind === 'circle' ? { x: z.x, y: z.y } : body);
            break;
          }
        }
        break;
      case 'charge': {
        const z = zones[0];
        if (z?.kind === 'line')
          f.state = {
            kind: 'dash',
            dir: { x: z.dx, y: z.dy },
            left: z.length,
            damage: a.damage,
            hit: false,
            r: z.r,
          };
        break;
      }
      case 'ring':
        for (const dir of ringDirections(a.count, body, hero))
          this.combat.fireMob(
            a.projectile ?? 'fireball',
            body,
            dir,
            PROJECTILE_SPEED,
            PROJECTILE_RANGE,
            a.damage,
          );
        break;
      case 'summon': {
        const def = a.mob ? GAME_DATA.mobs.get(a.mob) : undefined;
        if (!def) break;
        for (let i = 0; i < a.count && f.minions.length < MAX_MINIONS; i++) {
          const ang = this.rng.next() * Math.PI * 2;
          const x = m.x + Math.cos(ang) * 30;
          const y = m.y + Math.sin(ang) * 30;
          const mm = this.mobs.spawnAt(def, x, y);
          if (mm) {
            this.effects.puff(x, y - 6, 0.9);
            f.minions.push(mm);
          }
        }
        break;
      }
    }
  }

  /** Телеграф: зона наливается цветом к моменту удара. */
  private draw(f: Fight): void {
    const g = this.gfx;
    g.clear();
    const st = f.state;
    if (st.kind !== 'windup') return;
    const k = 1 - Math.max(0, st.t) / st.total;
    const blink = Math.floor(this.time * 10) % 2 === 0 ? 1 : 0.75;
    for (const z of st.zones) {
      g.fillStyle(PALETTE.zone, (0.12 + 0.33 * k) * blink);
      g.lineStyle(1, PALETTE.zoneEdge, 0.9);
      if (z.kind === 'circle') {
        g.fillCircle(z.x, z.y, z.r);
        g.strokeCircle(z.x, z.y, z.r);
        // Внутренний круг растёт до края: видно, когда ударит
        g.fillStyle(PALETTE.zone, 0.25);
        g.fillCircle(z.x, z.y, z.r * k);
      } else {
        const nx = -z.dy * z.r;
        const ny = z.dx * z.r;
        const ex = z.x + z.dx * z.length;
        const ey = z.y + z.dy * z.length;
        const pts = [
          new Phaser.Math.Vector2(z.x + nx, z.y + ny),
          new Phaser.Math.Vector2(ex + nx, ey + ny),
          new Phaser.Math.Vector2(ex - nx, ey - ny),
          new Phaser.Math.Vector2(z.x - nx, z.y - ny),
        ];
        g.fillPoints(pts, true);
        g.strokePoints(pts, true);
      }
    }
    if (st.attack.kind === 'ring' || st.attack.kind === 'summon') {
      g.lineStyle(1, PALETTE.zoneEdge, 0.9);
      g.strokeCircle(f.mob.cx, f.mob.cy, 10 + 14 * k);
    }
  }

  destroy(): void {
    this.gfx.destroy();
  }
}
