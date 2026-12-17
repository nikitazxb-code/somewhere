import type { MobDef } from '../data/types';
import { normalize, type Vec2 } from '../input/moveVector';
import type { RandomFn } from './combat';

// ИИ моба без Phaser: патруль, преследование, замах и удар, отступление, возврат домой.

export type MobMode = 'idle' | 'wander' | 'chase' | 'windup' | 'recover' | 'flee' | 'return';

export interface Brain {
  mode: MobMode;
  timer: number;
  /** Остаток паузы между атаками. */
  cd: number;
  home: Vec2;
  wanderTo: Vec2 | null;
  /** Стая подняла тревогу или моба ранили: идёт в бой без проверки дистанции. */
  alerted: boolean;
  /** Сколько секунд моб упирается в препятствие. */
  stuck: number;
  /** Обход препятствия: направление и время. */
  detour: Vec2 | null;
  detourTime: number;
  /** Отступал ли уже (отступление одно за жизнь). */
  fled: boolean;
}

export interface Perception {
  self: Vec2;
  /** Позиция героя, если он жив и досягаем; иначе null. */
  target: Vec2 | null;
  hpRatio: number;
  dt: number;
  /** На прошлом шаге движение упёрлось в стену. */
  blocked: boolean;
}

export interface Intent {
  /** Направление и доля скорости (длина 0..1). */
  move: Vec2;
  /** Удар или выстрел происходит в этом кадре. */
  strike: boolean;
  /** Куда смотреть (для замаха). */
  face: Vec2 | null;
  /** Идёт замах (телеграф). */
  windingUp: boolean;
}

/** Как далеко моб уходит от дома, прежде чем вернуться. */
export const LEASH = 280;
const WANDER_RADIUS = 48;
const RECOVER_TIME = 0.3;
const FLEE_TIME = 2.5;

export function createBrain(home: Vec2): Brain {
  return {
    mode: 'idle',
    timer: 0,
    cd: 0,
    home: { ...home },
    wanderTo: null,
    alerted: false,
    stuck: 0,
    detour: null,
    detourTime: 0,
    fled: false,
  };
}

const STILL: Vec2 = { x: 0, y: 0 };

function toward(from: Vec2, to: Vec2, k = 1): Vec2 {
  const n = normalize({ x: to.x - from.x, y: to.y - from.y });
  return { x: n.x * k, y: n.y * k };
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Ранение: моб вступает в бой, даже если не видел героя. */
export function onHurt(b: Brain): void {
  b.alerted = true;
  if (b.mode === 'idle' || b.mode === 'wander' || b.mode === 'return') b.mode = 'chase';
}

export function think(b: Brain, def: MobDef, p: Perception, rand: RandomFn): Intent {
  b.cd = Math.max(0, b.cd - p.dt);
  const t = p.target;
  const d = t ? dist(p.self, t) : Infinity;
  const homeDist = dist(p.self, b.home);
  const out: Intent = { move: STILL, strike: false, face: t ? toward(p.self, t) : null, windingUp: false };

  // Замах нельзя прервать отходом: это телеграф для игрока
  if (b.mode === 'windup') {
    b.timer -= p.dt;
    out.windingUp = true;
    if (b.timer <= 0) {
      out.strike = true;
      out.windingUp = false;
      b.mode = 'recover';
      b.timer = RECOVER_TIME;
      b.cd = def.cooldown;
    }
    return out;
  }
  if (b.mode === 'recover') {
    b.timer -= p.dt;
    if (b.timer <= 0) b.mode = 'chase';
    return out;
  }

  if (!t) {
    if (b.mode === 'chase' || b.mode === 'flee') b.mode = 'return';
    b.alerted = false;
  }

  // Отступление при низком здоровье
  if (t && def.flee > 0 && !b.fled && p.hpRatio <= def.flee && (b.mode === 'chase' || b.mode === 'idle')) {
    b.mode = 'flee';
    b.fled = true;
    b.timer = FLEE_TIME;
  }

  switch (b.mode) {
    case 'flee': {
      b.timer -= p.dt;
      if (!t || b.timer <= 0 || d > def.aggro * 1.6) {
        b.mode = 'return';
        return out;
      }
      out.move = withDetour(b, p, toward(t, p.self));
      return out;
    }
    case 'idle':
    case 'wander': {
      if (t && (d <= def.aggro || b.alerted)) {
        b.mode = 'chase';
        b.alerted = false;
        return think(b, def, p, rand);
      }
      out.face = null;
      b.timer -= p.dt;
      if (b.mode === 'idle') {
        if (b.timer <= 0) {
          b.mode = 'wander';
          const a = rand() * Math.PI * 2;
          const r = rand() * WANDER_RADIUS;
          b.wanderTo = { x: b.home.x + Math.cos(a) * r, y: b.home.y + Math.sin(a) * r };
          b.timer = 4;
        }
        return out;
      }
      const to = b.wanderTo;
      if (!to || dist(p.self, to) < 3 || b.timer <= 0 || p.blocked) {
        b.mode = 'idle';
        b.timer = 1 + rand() * 2.5;
        return out;
      }
      out.move = toward(p.self, to, 0.4);
      return out;
    }
    case 'return': {
      out.face = null;
      if (t && d <= def.aggro * 0.6 && homeDist < LEASH * 0.7) {
        b.mode = 'chase';
        return out;
      }
      if (homeDist < 6) {
        b.mode = 'idle';
        b.timer = 1;
        b.fled = false;
        return out;
      }
      out.move = withDetour(b, p, toward(p.self, b.home, 0.8));
      return out;
    }
    case 'chase': {
      if (!t || homeDist > LEASH || d > def.aggro * 2.2) {
        b.mode = 'return';
        return out;
      }
      if (def.ai === 'ranged') {
        if (d < def.keepAway) out.move = withDetour(b, p, toward(t, p.self, 0.8));
        else if (d <= def.reach && b.cd <= 0) startWindup(b, def, out);
        else if (d > def.reach * 0.85) out.move = withDetour(b, p, toward(p.self, t));
        return out;
      }
      if (d <= def.reach && b.cd <= 0) startWindup(b, def, out);
      else if (d > def.reach * 0.7) out.move = withDetour(b, p, toward(p.self, t));
      return out;
    }
  }
  return out;
}

function startWindup(b: Brain, def: MobDef, out: Intent): void {
  b.mode = 'windup';
  b.timer = def.windup;
  out.windingUp = true;
  if (def.windup <= 0) {
    b.timer = 0;
  }
}

/** Простой обход: упёрлись — идём боком полсекунды. */
function withDetour(b: Brain, p: Perception, dir: Vec2): Vec2 {
  if (p.blocked) b.stuck += p.dt;
  else b.stuck = Math.max(0, b.stuck - p.dt);
  if (b.detourTime > 0 && b.detour) {
    b.detourTime -= p.dt;
    return b.detour;
  }
  if (b.stuck > 0.4) {
    b.stuck = 0;
    // Поворот на 90° в сторону, которая меняется от попытки к попытке
    const sign = Math.floor(p.self.x + p.self.y) % 2 === 0 ? 1 : -1;
    b.detour = { x: -dir.y * sign, y: dir.x * sign };
    b.detourTime = 0.5;
    return b.detour;
  }
  return dir;
}
