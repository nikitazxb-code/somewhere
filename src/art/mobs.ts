import type { MobSprite } from '../data/types';
import type { PaletteKey } from './palette';
import { PixelCanvas } from './PixelCanvas';

/** Кадры моба: 0 и 1 — шаг, 2 — замах (телеграф удара). */
export const MOB_FRAMES = 3;

type Rect = (x: number, y: number, w: number, h: number, c: PaletteKey) => void;

/**
 * Спрайт моба по описанию из data/mobs.json. Смотрит вправо, влево — отражение.
 * Рисуется в сетке 16×16 и масштабируется до size (24 для крупных).
 */
export function drawMob(sp: MobSprite, frame: number): PixelCanvas {
  const p = new PixelCanvas(sp.size, sp.size);
  const k = sp.size / 16;
  const r: Rect = (x, y, w, h, c) =>
    p.rect(
      Math.round(x * k),
      Math.round(y * k),
      Math.max(1, Math.round(w * k)),
      Math.max(1, Math.round(h * k)),
      c,
    );
  const step = frame === 1 ? 1 : 0;
  const windup = frame === 2;
  const c = sp.colors;

  switch (sp.shape) {
    case 'beast': {
      const crouch = windup ? 1 : 0;
      // Ноги: пары расходятся при шаге
      r(4 + step, 12, 1, 3 - crouch, c.shade);
      r(6 - step, 12, 1, 3 - crouch, c.shade);
      r(10 + step, 12, 1, 3 - crouch, c.shade);
      r(12 - step, 12, 1, 3 - crouch, c.shade);
      // Туловище
      r(3, 8 + crouch, 11, 4, c.main);
      r(4, 11 + crouch, 9, 1, c.accent);
      r(3, 8 + crouch, 11, 1, c.shade);
      // Хвост
      r(1, 8 + crouch - step, 2, 1, c.main);
      // Голова вытянута вперёд, при замахе ниже
      r(11, 5 + crouch * 2, 4, 4, c.main);
      r(15, 7 + crouch * 2, 1, 2, c.shade);
      r(11, 4 + crouch * 2, 1, 1, c.shade);
      r(13, 4 + crouch * 2, 1, 1, c.shade);
      r(13, 6 + crouch * 2, 1, 1, c.eye);
      r(14, 8 + crouch * 2, 1, 1, c.accent);
      break;
    }
    case 'humanoid': {
      const lift = windup ? 0 : step;
      // Ноги
      r(6, 12, 2, 3 - lift, c.clothShade);
      r(9, 12, 2, 3 - (step ? 0 : 1) + (windup ? 1 : 0), c.clothShade);
      // Корпус
      r(5, 7, 6, 5, c.cloth);
      r(5, 7, 1, 5, c.clothShade);
      // Голова
      r(5, 2, 6, 5, c.main);
      r(5, 6, 6, 1, c.shade);
      r(9, 4, 1, 1, c.eye);
      r(7, 4, 1, 1, c.eye);
      if (sp.size === 16 && c.cloth !== c.main) r(5, 2, 6, 1, c.clothShade);
      if (sp.crown) {
        // Корона боссов
        r(5, 1, 6, 1, 'gold');
        r(5, 0, 1, 1, 'gold');
        r(7, 0, 2, 1, 'goldDark');
        r(10, 0, 1, 1, 'gold');
      }
      // Рука и оружие: при замахе поднято за голову
      drawMobWeapon(r, sp, windup, c.main);
      break;
    }
    case 'spider': {
      const lg = (x: number, y: number, dy: number) => r(x, y + dy, 1, 2, c.shade);
      for (const [x, i] of [
        [2, 0],
        [4, 1],
        [11, 2],
        [13, 3],
      ] as const) {
        const dy = (i + step) % 2 === 0 ? 0 : 1;
        lg(x, 10, dy);
        lg(x, 6, -dy);
      }
      r(1, 8, 2, 1, c.shade);
      r(13, 8, 2, 1, c.shade);
      p.ellipse(6 * k, (windup ? 8 : 9) * k, 3.5 * k, 3 * k, c.main);
      p.ellipse(11 * k, (windup ? 8 : 9) * k, 2.5 * k, 2 * k, c.main);
      r(4, windup ? 6 : 7, 3, 1, c.accent);
      r(11, windup ? 7 : 8, 1, 1, c.eye);
      r(13, windup ? 7 : 8, 1, 1, c.eye);
      break;
    }
    case 'blob': {
      // Желе: сжимается при шаге, вытягивается при замахе
      const h = windup ? 9 : 7 - step;
      const w = windup ? 5 : 6 + step;
      p.ellipse(8 * k, (15 - h / 2) * k, w * k, (h / 2) * k, c.main);
      r(3, 14, 10, 1, c.shade);
      r(5, 15 - h + 2, 2, 1, c.accent);
      r(10, 14 - h / 2, 1, 1, c.accent);
      r(9, 15 - h / 2 - 1, 1, 2, c.eye);
      r(11, 15 - h / 2 - 1, 1, 2, c.eye);
      break;
    }
    case 'toad': {
      const hop = step ? 1 : 0;
      p.ellipse(8 * k, (11 - hop) * k, 6 * k, (windup ? 4.5 : 3.5) * k, c.main);
      r(3, 13 - hop, 10, 1, c.shade);
      r(2, 13, 3, 2, c.shade);
      r(11, 13, 3, 2, c.shade);
      r(10, 6 - hop, 3, 3, c.main);
      r(6, 7 - hop, 3, 2, c.main);
      r(11, 7 - hop, 1, 1, c.eye);
      r(7, 8 - hop, 1, 1, c.eye);
      r(5, 10 - hop, 1, 1, c.accent);
      r(8, 11 - hop, 1, 1, c.accent);
      r(4, 12 - hop, 1, 1, c.accent);
      if (windup) r(12, 10, 3, 1, c.accent);
      break;
    }
    case 'treant': {
      // Древень: ствол-туловище, крона, ветви-руки, корни-ноги
      const lift = windup ? 1 : 0;
      r(5 + step, 13, 2, 2, c.shade);
      r(9 - step, 13, 2, 2, c.shade);
      r(5, 6, 6, 8, c.main);
      r(5, 6, 1, 8, c.shade);
      r(8, 9, 1, 3, c.shade);
      p.ellipse(8 * k, (4 - lift) * k, 6 * k, 4 * k, c.cloth);
      r(4, 2 - lift, 3, 2, c.clothShade);
      r(10, 4 - lift, 2, 2, c.clothShade);
      r(6, 8, 1, 1, c.eye);
      r(9, 8, 1, 1, c.eye);
      if (windup) {
        r(1, 3, 2, 5, c.main);
        r(13, 3, 2, 5, c.main);
        r(0, 2, 2, 2, c.cloth);
        r(14, 2, 2, 2, c.cloth);
      } else {
        r(2, 8, 3, 2, c.main);
        r(11, 8, 3, 2, c.main);
        r(1, 10 + step, 2, 2, c.cloth);
        r(13, 10 - step, 2, 2, c.cloth);
      }
      r(6, 11, 4, 1, c.accent);
      break;
    }
    case 'wraith': {
      // Призрак в капюшоне: парит, руки разводит при замахе
      const hover = step;
      p.ellipse(8 * k, (12 - hover) * k, 5 * k, 3 * k, c.clothShade);
      r(4, 5 - hover, 8, 8, c.cloth);
      r(4, 5 - hover, 1, 8, c.clothShade);
      r(5, 1 - hover, 6, 5, c.cloth);
      r(6, 3 - hover, 4, 3, c.main);
      r(6, 4 - hover, 1, 1, c.eye);
      r(9, 4 - hover, 1, 1, c.eye);
      r(7, 8 - hover, 2, 2, c.accent);
      if (windup) {
        r(1, 4, 3, 2, c.cloth);
        r(12, 4, 3, 2, c.cloth);
        r(0, 3, 1, 1, c.accent);
        r(15, 3, 1, 1, c.accent);
      } else {
        r(3, 8 - hover, 2, 3, c.cloth);
        r(11, 8 - hover, 2, 3, c.cloth);
      }
      if (sp.crown) {
        r(5, 0 - hover, 6, 1, c.accent);
        r(5, 0, 1, 1, c.accent);
      }
      break;
    }
    case 'bat': {
      const up = step === 1 || windup;
      p.ellipse(8 * k, 8 * k, 2.5 * k, 3 * k, c.main);
      if (up) {
        r(1, 3, 5, 2, c.shade);
        r(10, 3, 5, 2, c.shade);
        r(3, 5, 3, 2, c.shade);
        r(10, 5, 3, 2, c.shade);
      } else {
        r(1, 8, 5, 2, c.shade);
        r(10, 8, 5, 2, c.shade);
        r(2, 10, 2, 1, c.shade);
        r(12, 10, 2, 1, c.shade);
      }
      r(6, 4, 1, 2, c.main);
      r(9, 4, 1, 2, c.main);
      r(7, 7, 1, 1, c.eye);
      r(9, 7, 1, 1, c.eye);
      r(8, 9, 1, 1, c.accent);
      break;
    }
  }
  p.outline();
  return p;
}

function drawMobWeapon(r: Rect, sp: MobSprite, windup: boolean, hand: PaletteKey): void {
  const c = sp.colors;
  // Рука
  if (windup) r(10, 5, 1, 3, hand);
  else r(10, 8, 1, 3, hand);
  const hy = windup ? 5 : 10;
  switch (sp.weapon) {
    case 'none':
      break;
    case 'sword':
      if (windup) r(10, 0, 1, 5, c.accent);
      else r(11, 5, 1, 5, c.accent);
      break;
    case 'club':
      if (windup) {
        r(10, 1, 1, 4, 'bark');
        r(9, 0, 3, 2, c.accent);
      } else {
        r(11, 7, 1, 4, 'bark');
        r(11, 6, 2, 2, c.accent);
      }
      break;
    case 'axe':
      if (windup) {
        r(10, 0, 1, 5, 'bark');
        r(11, 0, 2, 3, c.accent);
      } else {
        r(11, 6, 1, 5, 'bark');
        r(12, 6, 2, 3, c.accent);
      }
      break;
    case 'bow':
      r(12, hy - 4, 1, 8, c.accent);
      r(13, hy - 5, 1, 1, c.accent);
      r(13, hy + 4, 1, 1, c.accent);
      if (windup) r(10, hy, 3, 1, 'white');
      break;
    case 'staff':
      r(12, windup ? 1 : 4, 1, 11, 'bark');
      r(11, windup ? 0 : 3, 3, 2, c.accent);
      break;
  }
}
