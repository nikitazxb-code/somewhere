// Чистая логика боссов: фазы, выбор приёма, попадание в зоны. Без Phaser.
import type { BossAttack, BossDef } from '../data/types';
import type { Vec2 } from '../input/moveVector';

/** Текущая фаза по доле здоровья: последняя, чей порог не выше. */
export function phaseIndex(def: BossDef, hpRatio: number): number {
  let idx = 0;
  def.phases.forEach((p, i) => {
    if (hpRatio <= p.hp) idx = i;
  });
  return idx;
}

/** Круглая зона. */
export interface CircleZone {
  kind: 'circle';
  x: number;
  y: number;
  r: number;
}

/** Полоса рывка: от точки по направлению на длину, шириной 2·r. */
export interface LineZone {
  kind: 'line';
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  r: number;
}

export type Zone = CircleZone | LineZone;

export function inZone(z: Zone, p: Vec2, bodyR = 4): boolean {
  if (z.kind === 'circle') return Math.hypot(p.x - z.x, p.y - z.y) <= z.r + bodyR;
  const px = p.x - z.x;
  const py = p.y - z.y;
  const along = px * z.dx + py * z.dy;
  if (along < -bodyR || along > z.length + bodyR) return false;
  const side = Math.abs(px * -z.dy + py * z.dx);
  return side <= z.r + bodyR;
}

/**
 * Зоны приёма. target раскладывает несколько кругов: первый под героем,
 * остальные вокруг (rand даёт смещения), чтобы стоять на месте было нельзя.
 */
export function attackZones(a: BossAttack, boss: Vec2, hero: Vec2, rand: () => number): Zone[] {
  switch (a.kind) {
    case 'slam':
      return [{ kind: 'circle', x: boss.x, y: boss.y, r: a.radius }];
    case 'target': {
      const out: Zone[] = [{ kind: 'circle', x: hero.x, y: hero.y, r: a.radius }];
      for (let i = 1; i < a.count; i++) {
        const ang = rand() * Math.PI * 2;
        const d = a.radius * (1.2 + rand() * 1.6);
        out.push({
          kind: 'circle',
          x: hero.x + Math.cos(ang) * d,
          y: hero.y + Math.sin(ang) * d,
          r: a.radius,
        });
      }
      return out;
    }
    case 'charge': {
      const dx = hero.x - boss.x;
      const dy = hero.y - boss.y;
      const len = Math.hypot(dx, dy) || 1;
      return [
        { kind: 'line', x: boss.x, y: boss.y, dx: dx / len, dy: dy / len, length: a.length, r: a.radius },
      ];
    }
    default:
      return [];
  }
}

/** Направления веера снарядов: равномерно по кругу, первый — на героя. */
export function ringDirections(count: number, boss: Vec2, hero: Vec2): Vec2[] {
  const base = Math.atan2(hero.y - boss.y, hero.x - boss.x);
  return Array.from({ length: count }, (_, i) => {
    const a = base + (i / count) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
}
