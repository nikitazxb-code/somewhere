import type { Solid } from '../world/collision';
import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TILE } from '../art/tiles';
import type { MobDef } from '../data/types';
import { Mob } from '../entities/Mob';
import type { Vec2 } from '../input/moveVector';
import type { TileWorld } from '../world/TileWorld';
import { boxBlocked, moveBox } from '../world/collision';
import type { Rng } from '../world/rng';
import { think } from './mobBrain';
import { mobsForBiome, pickWeighted } from './spawnTable';

/** Лимит мобов (живых и спящих). Вместе со снарядами укладываемся в 60 сущностей. */
export const MAX_MOBS = 28;
/** Сколько мобов держим рядом с героем. */
const TARGET_NEARBY = 12;
/** Радиусы в тайлах: активность, спавн, удаление. */
const ACTIVE_RADIUS = 24;
const SPAWN_MIN = 14;
const SPAWN_MAX = 22;
const DESPAWN_RADIUS = 42;
/** Вокруг точек отдыха мобы не появляются. */
const SAFE_RADIUS = 14;
const SPAWN_INTERVAL = 0.6;

export interface MobTarget {
  /** Центр тела героя или null (мёртв, невидим). */
  pos: Vec2 | null;
}

export interface MobHooks {
  /** Моб завершил замах: ближний удар или выстрел. */
  strike(mob: Mob): void;
}

/** Пул мобов: спавн по биомам, сон вне радиуса активности, ИИ и движение. */
export class MobManager {
  private pool: Mob[] = [];
  private spawnAcc = 0;
  private nextPack = 1;
  private bars: Phaser.GameObjects.Graphics;
  /** Точки, рядом с которыми мобы не появляются (костры, трактиры). */
  safePoints: Vec2[] = [];
  /** Дополнительная проверка безопасного места (деревни), координаты в пикселях. */
  isSafe: (x: number, y: number) => boolean = () => false;
  /** Случайное появление мобов по биому (в подземелье выключено). */
  spawning = true;
  /** Опасность (ночь): больше мобов рядом и чаще появляются. 1 — день. */
  danger = 1;
  /** Удалять мобов далеко от героя (в подземелье выключено: мобы стоят в комнатах). */
  despawnFar = true;

  constructor(
    private scene: Phaser.Scene,
    private store: TileWorld,
    private rng: Rng,
  ) {
    this.bars = scene.add.graphics().setDepth(5e5);
  }

  /** Живые мобы (включая спящих). */
  get alive(): Mob[] {
    return this.pool.filter((m) => !m.dead);
  }

  get aliveCount(): number {
    let n = 0;
    for (const m of this.pool) if (!m.dead) n++;
    return n;
  }

  private obtain(): Mob | null {
    const free = this.pool.find((m) => m.dead);
    if (free) return free;
    if (this.pool.length >= MAX_MOBS) return null;
    const m = new Mob(this.scene);
    this.pool.push(m);
    return m;
  }

  private blocked = (tx: number, ty: number): Solid => this.store.solidAt(tx, ty);

  /** Поставить моба в точку (ноги), если там свободно. */
  spawnAt(def: MobDef, x: number, y: number, packId = this.nextPack++): Mob | null {
    if (boxBlocked({ x, y, w: 12, h: 6 }, TILE, this.blocked)) return null;
    const m = this.obtain();
    if (!m) return null;
    m.spawn(def, x, y, packId);
    return m;
  }

  /** Стая вокруг точки; число по pack из данных. */
  spawnPack(def: MobDef, x: number, y: number, tag: string | null = null, min = 0): number {
    const n = Math.max(min, this.rng.int(def.pack[0], def.pack[1]));
    const pack = this.nextPack++;
    let made = 0;
    for (let i = 0; i < n * 3 && made < n; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const r = i === 0 ? 0 : this.rng.float(10, 30);
      const m = this.spawnAt(def, x + Math.cos(a) * r, y + Math.sin(a) * r, pack);
      if (m) {
        m.tag = tag;
        made++;
      }
    }
    return made;
  }

  private trySpawn(player: Vec2, view: Phaser.Geom.Rectangle): void {
    let near = 0;
    for (const m of this.pool) if (!m.dead && !m.asleep) near++;
    if (near >= Math.round(TARGET_NEARBY * this.danger) || this.aliveCount >= MAX_MOBS) return;
    const a = this.rng.next() * Math.PI * 2;
    const r = this.rng.float(SPAWN_MIN, SPAWN_MAX) * TILE;
    const x = player.x + Math.cos(a) * r;
    const y = player.y + Math.sin(a) * r;
    // Не на глазах у игрока
    if (Phaser.Geom.Rectangle.Contains(view, x, y) || this.nearSafe(x, y)) return;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (this.store.isBlocked(tx, ty)) return;
    const def = pickWeighted(mobsForBiome(this.store.biomeAt(tx, ty)), () => this.rng.next());
    if (def) this.spawnPack(def, (tx + 0.5) * TILE, (ty + 0.9) * TILE);
  }

  private nearSafe(x: number, y: number): boolean {
    const lim = SAFE_RADIUS * TILE;
    return this.isSafe(x, y) || this.safePoints.some((p) => Math.hypot(p.x - x, p.y - y) < lim);
  }

  update(dt: number, target: MobTarget, player: Vec2, view: Phaser.Geom.Rectangle, hooks: MobHooks): void {
    this.spawnAcc += dt;
    if (this.spawning && this.spawnAcc >= SPAWN_INTERVAL / this.danger) {
      this.spawnAcc = 0;
      this.trySpawn(player, view);
    }
    const activeR = ACTIVE_RADIUS * TILE;
    const despawnR = DESPAWN_RADIUS * TILE;
    const rand = () => this.rng.next();

    for (const m of this.pool) {
      if (m.dead || m.controlled) continue;
      const d = Math.hypot(m.x - player.x, m.y - player.y);
      if (this.despawnFar && d > despawnR) {
        m.disable();
        continue;
      }
      const sleep = d > activeR;
      if (sleep !== m.asleep) m.setAsleep(sleep);
      if (sleep) continue;

      m.tickTimers(dt);
      const intent = think(
        m.brain,
        m.def,
        { self: { x: m.cx, y: m.cy }, target: target.pos, hpRatio: m.hp / m.def.hp, dt, blocked: m.blocked },
        rand,
      );
      m.windingUp = intent.windingUp;
      if (intent.strike) hooks.strike(m);
      if (intent.windingUp || intent.strike) this.alertPack(m);
      else if (m.brain.mode === 'chase' && m.def.packAlert) this.alertPack(m);

      let vx = intent.move.x * m.def.speed;
      let vy = intent.move.y * m.def.speed;
      if (m.kbTime > 0) {
        vx = m.kb.x;
        vy = m.kb.y;
      }
      const moving = Math.abs(vx) + Math.abs(vy) > 1;
      if (moving) {
        const next = moveBox({ x: m.x, y: m.y, w: m.boxW, h: m.boxH }, vx * dt, vy * dt, TILE, this.blocked);
        const want = Math.hypot(vx * dt, vy * dt);
        const got = Math.hypot(next.x - m.x, next.y - m.y);
        m.blocked = m.kbTime <= 0 && got < want * 0.3;
        m.setPosition(next.x, next.y);
      } else m.blocked = false;
      m.syncVisuals(intent.face ?? (moving ? { x: vx, y: vy } : null), moving && m.kbTime <= 0);
    }
    this.separate();
    this.drawBars();
  }

  /** Стая: один заметил героя — идут все. */
  private alertPack(src: Mob): void {
    if (!src.def.packAlert) return;
    for (const m of this.pool)
      if (
        !m.dead &&
        m !== src &&
        m.packId === src.packId &&
        (m.brain.mode === 'idle' || m.brain.mode === 'wander')
      )
        m.brain.alerted = true;
  }

  /** Мобы не слипаются в одну точку. */
  private separate(): void {
    const list = this.pool.filter((m) => !m.dead && !m.asleep);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i] as Mob;
        const b = list[j] as Mob;
        const min = (a.boxW + b.boxW) / 2;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= min || d < 1e-3) continue;
        const push = (min - d) / 2;
        const nx = (dx / d) * push;
        const ny = (dy / d) * push;
        const pa = moveBox({ x: a.x, y: a.y, w: a.boxW, h: a.boxH }, -nx, -ny, TILE, this.blocked);
        const pb = moveBox({ x: b.x, y: b.y, w: b.boxW, h: b.boxH }, nx, ny, TILE, this.blocked);
        a.setPosition(pa.x, pa.y);
        b.setPosition(pb.x, pb.y);
      }
  }

  /** Полоски здоровья над ранеными мобами. */
  private drawBars(): void {
    const g = this.bars;
    g.clear();
    for (const m of this.pool) {
      if (m.dead || m.asleep || m.controlled || m.hp >= m.def.hp) continue;
      const w = Math.round(m.def.sprite.size * 0.75);
      const x = Math.round(m.x - w / 2);
      const y = Math.round(m.y - m.def.sprite.size - 3);
      g.fillStyle(PALETTE.outline, 1).fillRect(x - 1, y - 1, w + 2, 4);
      g.fillStyle(PALETTE.hpBarBack, 1).fillRect(x, y, w, 2);
      g.fillStyle(PALETTE.hpBar, 1).fillRect(x, y, Math.max(1, Math.round((w * m.hp) / m.def.hp)), 2);
    }
  }

  /** Ближайший живой моб к точке в пределах радиуса (по центру тела). */
  nearest(x: number, y: number, maxDist: number, filter?: (m: Mob) => boolean): Mob | null {
    let best: Mob | null = null;
    let bestD = maxDist;
    for (const m of this.pool) {
      if (m.dead || m.asleep) continue;
      const d = Math.hypot(m.cx - x, m.cy - y) - m.radius;
      if (d <= bestD && (!filter || filter(m))) {
        best = m;
        bestD = d;
      }
    }
    return best;
  }

  /** Моб под точкой (клик мышью), с запасом для мелких целей. */
  pick(x: number, y: number): Mob | null {
    return this.nearest(x, y, 6);
  }

  forEachActive(cb: (m: Mob) => void): void {
    for (const m of this.pool) if (!m.dead && !m.asleep) cb(m);
  }

  /** Убрать мобов в радиусе (пикс.), например вокруг точки возрождения. */
  clearAround(x: number, y: number, r: number): void {
    for (const m of this.pool) if (!m.dead && Math.hypot(m.x - x, m.y - y) < r) m.disable();
  }

  /** Сменить тайловый мир (вход в подземелье и выход). Все мобы убираются. */
  setWorld(world: TileWorld): void {
    this.store = world;
    for (const m of this.pool) if (!m.dead) m.disable();
  }

  destroy(): void {
    for (const m of this.pool) m.destroy();
    this.pool = [];
    this.bars.destroy();
  }
}
